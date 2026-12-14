import { useState } from "react";
import type { FormEvent } from "react";
import { addStoreCategory, deleteStoreCategory, renameStoreCategory } from "../../lib/api";
import type { StoreCategory } from "../../lib/api";
import "../../styles/products.css";
import "../../styles/seller.css";

interface Props {
  categories: StoreCategory[];
  onChanged: () => void;
}

const row = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } as const;

export default function CategoryManager({ categories, onChanged }: Props) {
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await run(() => addStoreCategory(name.trim()))) setName("");
  };

  const save = async (id: number) => {
    if (await run(() => renameStoreCategory(id, editName.trim()))) setEditingId(null);
  };

  const remove = async (c: StoreCategory) => {
    const msg =
      c.productCount > 0
        ? 'Delete "' + c.name + '"? Its ' + c.productCount + " product(s) stay listed but lose this category."
        : 'Delete "' + c.name + '"?';
    if (!window.confirm(msg)) return;
    await run(() => deleteStoreCategory(c.id));
  };

  return (
    <section className="panel-block" style={{ marginBottom: 16 }}>
      <h3 className="panel-title">Store categories</h3>
      <p className="panel-subtitle">
        Group your products, like Backpacks or Pens. Shoppers can filter your store page by these.
      </p>

      <form onSubmit={add} style={row}>
        <input
          className="plain-input"
          type="text"
          maxLength={40}
          placeholder="New category name"
          aria-label="New category name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="btn-small btn-small--solid" disabled={busy || name.trim().length < 2}>
          Add category
        </button>
      </form>

      {error && <p className="app-error">{error}</p>}

      {categories.length === 0 ? (
        <p className="field-note">No categories yet.</p>
      ) : (
        <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
          {categories.map((c) => (
            <div key={c.id} style={row}>
              {editingId === c.id ? (
                <>
                  <input
                    className="plain-input"
                    type="text"
                    maxLength={40}
                    aria-label="Category name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-small btn-small--solid"
                    disabled={busy || editName.trim().length < 2}
                    onClick={() => void save(c.id)}
                  >
                    Save
                  </button>
                  <button type="button" className="btn-small btn-small--outline" onClick={() => setEditingId(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <strong>{c.name}</strong>
                  <span className="field-note">
                    {c.productCount} {c.productCount === 1 ? "product" : "products"}
                  </span>
                  <button
                    type="button"
                    className="btn-small btn-small--outline"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(c.id);
                      setEditName(c.name);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="btn-small btn-small--outline"
                    disabled={busy}
                    onClick={() => void remove(c)}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
