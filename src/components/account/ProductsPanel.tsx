import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  assetUrl,
  getProduct,
  listCategories,
  listMyStoreCategories,
  listMyProducts,
  setProductStatus,
} from "../../lib/api";
import type { Category, ProductDetail, ProductStatus, ProductSummary, StoreCategory } from "../../lib/api";
import { CONDITION_LABEL, formatPrice } from "../../lib/products";
import ProductEditor from "./ProductEditor";
import CategoryManager from "./CategoryManager";
import StarRating from "../StarRating";
import "../../styles/products.css";
import "../../styles/seller.css";

type Mode = { kind: "list" } | { kind: "new" } | { kind: "edit"; product: ProductDetail };

interface Props {
  onChanged?: () => void;
}

export default function ProductsPanel({ onChanged }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [storeCategories, setStoreCategories] = useState<StoreCategory[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const reload = useCallback(async () => {
    try {
      setProducts(await listMyProducts());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your products.");
    } finally {
      setLoading(false);
    }
  }, []);

  const reloadStoreCategories = useCallback(async () => {
    try {
      setStoreCategories(await listMyStoreCategories());
    } catch {
      /* the manager shows its own errors */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    listCategories()
      .then((c) => {
        if (!cancelled) setCategories(c);
      })
      .catch(() => undefined);
    void reload();
    void reloadStoreCategories();
    return () => {
      cancelled = true;
    };
  }, [reload, reloadStoreCategories]);

  const startEdit = async (id: number) => {
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      setMode({ kind: "edit", product: await getProduct(id) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open this listing.");
    } finally {
      setBusyId(null);
    }
  };

  const changeStatus = async (product: ProductSummary, status: ProductStatus) => {
    if (status === "removed" && !window.confirm(`Remove "${product.title}"? Buyers will no longer see it.`)) return;
    setBusyId(product.id);
    setError("");
    setMessage("");
    try {
      await setProductStatus(product.id, status);
      await reload();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const saved = async (text: string) => {
    setMode({ kind: "list" });
    setMessage(text);
    await reload();
    onChanged?.();
  };

  if (mode.kind === "new") {
    return (
      <ProductEditor
        categories={categories}
        storeCategories={storeCategories}
        onCancel={() => setMode({ kind: "list" })}
        onSaved={() => void saved("Product posted! It is now on the Home page.")}
      />
    );
  }
  if (mode.kind === "edit") {
    return (
      <ProductEditor
        key={mode.product.id}
        categories={categories}
        storeCategories={storeCategories}
        product={mode.product}
        onCancel={() => setMode({ kind: "list" })}
        onSaved={() => void saved("Changes saved.")}
      />
    );
  }

  return (
    <div className="panel-block panel-block--wide">
      <div className="editor__head">
        <h2 className="panel-title">My products</h2>
        <button type="button" className="btn-small btn-small--solid" onClick={() => setMode({ kind: "new" })}>
          Add a product
        </button>
      </div>
      <p className="panel-subtitle">Edit photos, choices, quantities, and prices any time.</p>

      <CategoryManager
        categories={storeCategories}
        onChanged={() => {
          void reloadStoreCategories();
          void reload();
        }}
      />

      {message && <p className="form-message form-message--success">{message}</p>}
      {error && <p className="app-error">{error}</p>}

      {loading ? (
        <p className="page-subtitle">Loading...</p>
      ) : products.length === 0 ? (
        <section className="empty-state">
          <h2>No products yet</h2>
          <p>Add your first product. One listing can hold many choices, each with its own photo and quantity.</p>
        </section>
      ) : (
        <div className="listing-list">
          {products.map((p) => (
            <article key={p.id} className="listing">
              <div className="listing__img">
                {p.coverUrl ? <img src={assetUrl(p.coverUrl)} alt={p.title} /> : <span>No photo</span>}
              </div>
              <div className="listing__body">
                <div className="listing__head">
                  <h3>{p.title}</h3>
                  <span className={`badge badge--${p.status === "active" ? "answered" : "closed"}`}>
                    {p.status === "active" ? "Listed" : "Sold out / hidden"}
                  </span>
                </div>
                <p className="listing__meta">
                  {formatPrice(p.price)} | {CONDITION_LABEL[p.condition]} | {p.categoryName}{p.storeCategoryName ? " | " + p.storeCategoryName : ""}
                </p>
                <p className="listing__stats">
                  <span>
                    <strong>{p.variantCount > 1 ? `${p.variantCount} choices` : "1 item"}</strong>
                  </span>
                  <span>
                    <strong>{p.stock}</strong> in stock
                  </span>
                  <span>
                    <strong>{p.soldCount}</strong> sold
                  </span>
                  {p.ratingCount > 0 && p.ratingAverage !== null ? (
                    <span className="listing__rating">
                      <StarRating value={p.ratingAverage} size={14} /> {p.ratingAverage.toFixed(1)} ({p.ratingCount})
                    </span>
                  ) : (
                    <span>No reviews yet</span>
                  )}
                </p>
                {p.stock === 0 && p.status === "active" && <p className="listing__warn">All choices are sold out. Edit the listing to restock.</p>}
                <div className="my-product__actions">
                  <button
                    type="button"
                    className="btn-small btn-small--solid"
                    disabled={busyId === p.id}
                    onClick={() => void startEdit(p.id)}
                  >
                    Edit
                  </button>
                  <Link to={`/product/${p.id}`} className="btn-small btn-small--outline">
                    View page
                  </Link>
                  {p.status === "active" ? (
                    <button
                      type="button"
                      className="btn-small btn-small--outline"
                      disabled={busyId === p.id}
                      onClick={() => void changeStatus(p, "sold")}
                    >
                      Mark as sold
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-small btn-small--outline"
                      disabled={busyId === p.id}
                      onClick={() => void changeStatus(p, "active")}
                    >
                      Relist
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-small btn-small--outline"
                    disabled={busyId === p.id}
                    onClick={() => void changeStatus(p, "removed")}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
