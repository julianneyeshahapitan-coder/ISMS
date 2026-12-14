import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { ApiError, assetUrl, createProduct, updateProduct } from "../../lib/api";
import type { Category, ItemCondition, ProductDetail, StoreCategory } from "../../lib/api";
import { CONDITIONS, CONDITION_LABEL } from "../../lib/products";
import "../../styles/products.css";
import "../../styles/seller.css";

const MAX_PHOTOS = 10;
const MAX_CHOICES = 50;
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

interface GalleryItem {
  key: string;
  id?: number; // a photo that is already saved
  url?: string;
  file?: File; // a photo that was just picked
  preview?: string;
}

interface Choice {
  key: string;
  id?: number;
  name: string;
  stock: string;
  photoUrl: string | null; // saved photo
  file?: File; // newly picked photo
  preview?: string;
  removePhoto: boolean;
}

interface Values {
  title: string;
  description: string;
  price: string;
  categoryId: string;
  storeCategoryId: string;
  condition: ItemCondition;
}

type FieldName = keyof Values | "photos" | "variants" | "stock";
type Errors = Partial<Record<FieldName, string>>;

const FIELDS: FieldName[] = ["title", "description", "price", "categoryId", "storeCategoryId", "condition", "photos", "variants", "stock"];

interface Props {
  categories: Category[];
  storeCategories: StoreCategory[];
  product?: ProductDetail; // present when editing
  onSaved: () => void;
  onCancel: () => void;
}

function pictureProblem(file: File): string {
  if (!TYPES.includes(file.type)) return "Only JPG, PNG, or WebP photos are allowed.";
  if (file.size > MAX_BYTES) return "Each photo must be 5 MB or smaller.";
  return "";
}

export default function ProductEditor({ categories, storeCategories, product, onSaved, onCancel }: Props) {
  const editing = product !== undefined;
  const single =
    product !== undefined && product.variants.length === 1 && product.variants[0]?.name === "Standard";

  const counter = useRef(1);
  const nextKey = () => `k${counter.current++}`;
  const previews = useRef<string[]>([]);
  const makePreview = (file: File) => {
    const url = URL.createObjectURL(file);
    previews.current.push(url);
    return url;
  };
  useEffect(() => {
    const list = previews.current;
    return () => list.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const [values, setValues] = useState<Values>({
    title: product?.title ?? "",
    description: product?.description ?? "",
    price: product ? String(product.price) : "",
    categoryId: product ? String(product.categoryId) : "",
    storeCategoryId: product?.storeCategoryId ? String(product.storeCategoryId) : "",
    condition: product?.condition ?? "lightly_used",
  });
  const [useChoices, setUseChoices] = useState(editing ? !single : false);
  const [singleStock, setSingleStock] = useState(single ? String(product?.variants[0]?.stock ?? 1) : "1");
  const [gallery, setGallery] = useState<GalleryItem[]>(
    () => product?.photoItems.map((p) => ({ key: `p${p.id}`, id: p.id, url: p.url })) ?? []
  );
  const [choices, setChoices] = useState<Choice[]>(() =>
    product && !single
      ? product.variants.map((v) => ({
          key: `v${v.id}`,
          id: v.id,
          name: v.name,
          stock: String(v.stock),
          photoUrl: v.photoUrl,
          removePhoto: false,
        }))
      : []
  );
  const [bulkText, setBulkText] = useState("");
  const [genPrefix, setGenPrefix] = useState("");
  const [genCount, setGenCount] = useState("5");
  const [genStock, setGenStock] = useState("5");
  const [errors, setErrors] = useState<Errors>({});
  const [choiceNote, setChoiceNote] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
  };

  /* ---------- Gallery ---------- */

  const addPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    const next = [...gallery];
    let problem = "";
    for (const file of picked) {
      const bad = pictureProblem(file);
      if (bad) {
        problem = bad;
        continue;
      }
      if (next.length >= MAX_PHOTOS) {
        problem = `You can add up to ${MAX_PHOTOS} photos.`;
        break;
      }
      next.push({ key: nextKey(), file, preview: makePreview(file) });
    }
    setGallery(next);
    setErrors((prev) => ({ ...prev, photos: problem || undefined }));
  };

  const removePhoto = (key: string) => setGallery((g) => g.filter((x) => x.key !== key));

  const movePhoto = (key: string, by: number) =>
    setGallery((g) => {
      const i = g.findIndex((x) => x.key === key);
      const j = i + by;
      if (i < 0 || j < 0 || j >= g.length) return g;
      const copy = [...g];
      const [item] = copy.splice(i, 1);
      if (item) copy.splice(j, 0, item);
      return copy;
    });

  /* ---------- Choices ---------- */

  const updateChoice = (key: string, patch: Partial<Choice>) =>
    setChoices((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  const addChoice = () => {
    setChoices((list) =>
      list.length >= MAX_CHOICES
        ? list
        : [...list, { key: nextKey(), name: "", stock: "1", photoUrl: null, removePhoto: false }]
    );
  };

  const removeChoice = (key: string) => setChoices((list) => list.filter((c) => c.key !== key));

  const pickChoicePhoto = (key: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const bad = pictureProblem(file);
    if (bad) {
      setChoiceNote(bad);
      return;
    }
    setChoiceNote("");
    updateChoice(key, { file, preview: makePreview(file), removePhoto: false });
  };

  const clearChoicePhoto = (c: Choice) =>
    updateChoice(c.key, { file: undefined, preview: undefined, photoUrl: null, removePhoto: c.photoUrl !== null });

  // Adds several choices at once. Each new choice has a name and a stock number.
  const appendChoices = (rows: { name: string; stock: number }[]) => {
    const known = new Set(choices.map((c) => c.name.trim().toLowerCase()));
    const added: Choice[] = [];
    let skipped = 0;
    for (const row of rows) {
      const name = row.name.trim().slice(0, 60);
      if (!name || known.has(name.toLowerCase()) || choices.length + added.length >= MAX_CHOICES) {
        skipped++;
        continue;
      }
      known.add(name.toLowerCase());
      added.push({
        key: nextKey(),
        name,
        stock: String(Math.max(0, Math.min(9999, row.stock))),
        photoUrl: null,
        removePhoto: false,
      });
    }
    setChoices((list) => [...list, ...added]);
    setChoiceNote(
      skipped > 0
        ? `${added.length} added. ${skipped} skipped (empty, repeated, or over the limit of ${MAX_CHOICES}).`
        : `${added.length} added.`
    );
  };

  const addFromText = () => {
    const rows = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const at = line.lastIndexOf(",");
        const tail = at >= 0 ? Number(line.slice(at + 1).trim()) : NaN;
        return Number.isInteger(tail) && tail >= 0
          ? { name: line.slice(0, at), stock: tail }
          : { name: line, stock: 1 };
      });
    appendChoices(rows);
    setBulkText("");
  };

  const generate = () => {
    const count = Math.min(MAX_CHOICES, Math.max(0, Math.floor(Number(genCount))));
    const stock = Math.max(0, Math.floor(Number(genStock)));
    const prefix = genPrefix.trim();
    if (!prefix || !Number.isFinite(count) || count < 1 || !Number.isFinite(stock)) {
      setChoiceNote("Type a name and how many choices to create, for example Notebook and 5.");
      return;
    }
    appendChoices(Array.from({ length: count }, (_, i) => ({ name: `${prefix} ${i + 1}`, stock })));
  };

  /* ---------- Save ---------- */

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice("");

    const found: Errors = {};
    if (values.title.trim().length < 3) found.title = "Title must be at least 3 characters.";
    if (values.description.trim().length < 10) found.description = "Describe the item (at least 10 characters).";
    const price = Number(values.price);
    if (!Number.isFinite(price) || price <= 0) found.price = "Enter a price above 0.";
    if (!values.categoryId) found.categoryId = "Choose a category.";
    if (gallery.length === 0) found.photos = "Add at least one photo.";

    if (useChoices) {
      const names = new Set<string>();
      let total = 0;
      let problem = choices.length < 1 ? "Add at least one choice." : "";
      for (const c of choices) {
        if (problem) break;
        const name = c.name.trim();
        const stock = Number(c.stock);
        if (!name) problem = "Every choice needs a name.";
        else if (names.has(name.toLowerCase())) problem = `"${name}" is used twice. Choice names must be different.`;
        else if (!Number.isInteger(stock) || stock < 0 || stock > 9999) problem = "Stock must be a whole number from 0 to 9999.";
        else {
          names.add(name.toLowerCase());
          total += stock;
        }
      }
      if (!problem && !editing && total < 1) problem = "At least one choice needs stock.";
      if (problem) found.variants = problem;
    } else {
      const stock = Number(singleStock);
      if (!Number.isInteger(stock) || stock < (editing ? 0 : 1) || stock > 9999) {
        found.stock = editing ? "Enter how many you have (0 to 9999)." : "Enter how many you have (1 to 9999).";
      }
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const form = new FormData();
    form.set("title", values.title.trim());
    form.set("description", values.description.trim());
    form.set("price", String(price));
    form.set("categoryId", values.categoryId);
    form.set("storeCategoryId", values.storeCategoryId);
    form.set("condition", values.condition);

    let newIndex = 0;
    const order = gallery.map((g) => (g.id !== undefined ? g.id : `n${newIndex++}`));
    form.set("photoOrder", JSON.stringify(order));
    gallery.forEach((g) => {
      if (g.file) form.append("photos", g.file);
    });

    let photoKey = 0;
    if (useChoices) {
      const payload = choices.map((c) => {
        const entry: { id?: number; name: string; stock: number; photoKey?: number; removePhoto?: boolean } = {
          name: c.name.trim(),
          stock: Number(c.stock),
        };
        if (c.id !== undefined) entry.id = c.id;
        if (c.file) {
          entry.photoKey = photoKey++;
          form.append("variantPhotos", c.file);
        } else if (c.removePhoto) {
          entry.removePhoto = true;
        }
        return entry;
      });
      form.set("variants", JSON.stringify(payload));
    } else {
      // One item: reuse the existing single choice (if there is one) so nothing is duplicated.
      const first = product?.variants[0];
      form.set(
        "variants",
        JSON.stringify([
          single && first
            ? { id: first.id, name: first.name, stock: Number(singleStock) }
            : { name: "Standard", stock: Number(singleStock) },
        ])
      );
    }

    setSaving(true);
    try {
      if (product) await updateProduct(product.id, form);
      else await createProduct(form);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.field && (FIELDS as string[]).includes(err.field)) {
        setErrors({ [err.field]: err.message });
      } else {
        setNotice(err instanceof Error ? err.message : "Something went wrong.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="editor" onSubmit={handleSubmit} noValidate>
      <div className="editor__head">
        <h2 className="panel-title">{editing ? "Edit listing" : "Add a product"}</h2>
        <button type="button" className="btn-small btn-small--outline" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p className="panel-subtitle">
        {editing
          ? "Change the details, photos, and choices. Orders already placed are not affected."
          : "Add clear photos and an honest description. You can offer many choices in one listing."}
      </p>

      {notice && <p className="form-message form-message--error">{notice}</p>}

      <div className="product-form">
        <div className="field field--full">
          <label htmlFor="pe-title">Title</label>
          <input
            id="pe-title"
            name="title"
            type="text"
            maxLength={120}
            placeholder="e.g. Spiral notebooks, 5 cover designs"
            value={values.title}
            onChange={handleChange}
            aria-invalid={!!errors.title}
          />
          {errors.title && <span className="field__error">{errors.title}</span>}
        </div>

        <div className="field field--full">
          <label htmlFor="pe-description">Description</label>
          <textarea
            id="pe-description"
            name="description"
            maxLength={2000}
            placeholder="What is it, what condition is it in, and anything the buyer should know?"
            value={values.description}
            onChange={handleChange}
            aria-invalid={!!errors.description}
          />
          <span className="field-note">
            {values.description.length}/2000. You can use **bold** and lists that start with * or 1.
          </span>
          {errors.description && <span className="field__error">{errors.description}</span>}
        </div>

        <div className="field">
          <label htmlFor="pe-price">Price (PHP)</label>
          <input
            id="pe-price"
            name="price"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder="0.00"
            value={values.price}
            onChange={handleChange}
            aria-invalid={!!errors.price}
          />
          <span className="field-note">One price for every choice in this listing.</span>
          {errors.price && <span className="field__error">{errors.price}</span>}
        </div>

        <div className="field">
          <label htmlFor="pe-category">Category</label>
          <select
            id="pe-category"
            name="categoryId"
            className="plain-input"
            value={values.categoryId}
            onChange={handleChange}
            aria-invalid={!!errors.categoryId}
          >
            <option value="">Choose a category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {errors.categoryId && <span className="field__error">{errors.categoryId}</span>}
        </div>

        <div className="field">
          <label htmlFor="pe-condition">Condition</label>
          <select
            id="pe-condition"
            name="condition"
            className="plain-input"
            value={values.condition}
            onChange={handleChange}
          >
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {CONDITION_LABEL[c]}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="pe-store-category">Store category</label>
          <select
            id="pe-store-category"
            name="storeCategoryId"
            className="plain-input"
            value={values.storeCategoryId}
            onChange={handleChange}
          >
            <option value="">No category</option>
            {storeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span className="field-note">
            {storeCategories.length === 0
              ? "Create store categories first, in the Products tab."
              : "Groups this item on your store page."}
          </span>
        </div>

        {/* ---------- Photos ---------- */}
        <div className="field field--full">
          <label htmlFor="pe-photos">Photos ({gallery.length}/{MAX_PHOTOS})</label>
          <label className="btn-small btn-small--outline editor__pick">
            Choose photos
            <input
              id="pe-photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              onChange={addPhotos}
            />
          </label>
          <span className="field-note">
            Pick many at once (JPG, PNG, or WebP, 5 MB each). The first photo is the cover. Use the arrows to
            reorder.
          </span>
          {errors.photos && <span className="field__error">{errors.photos}</span>}

          {gallery.length > 0 && (
            <div className="gallery-edit">
              {gallery.map((g, i) => (
                <div key={g.key} className="gallery-edit__item">
                  <img src={g.preview ?? assetUrl(g.url ?? null)} alt={`Photo ${i + 1}`} />
                  {i === 0 && <span className="photo-preview__tag">Cover</span>}
                  <button
                    type="button"
                    className="photo-preview__remove"
                    aria-label={`Remove photo ${i + 1}`}
                    onClick={() => removePhoto(g.key)}
                  >
                    x
                  </button>
                  <div className="gallery-edit__move">
                    <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => movePhoto(g.key, -1)}>
                      &lsaquo;
                    </button>
                    <button
                      type="button"
                      aria-label="Move later"
                      disabled={i === gallery.length - 1}
                      onClick={() => movePhoto(g.key, 1)}
                    >
                      &rsaquo;
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ---------- Choices ---------- */}
        <div className="field field--full choices-editor">
          <span className="choices-editor__title">What are you selling?</span>
          <div className="choices-editor__modes" role="radiogroup" aria-label="What are you selling?">
            <label className="checkbox">
              <input type="radio" name="mode" checked={!useChoices} onChange={() => setUseChoices(false)} />
              One item (just set the quantity)
            </label>
            <label className="checkbox">
              <input
                type="radio"
                name="mode"
                checked={useChoices}
                onChange={() => {
                  setUseChoices(true);
                  if (choices.length === 0) {
                    setChoices([
                      { key: nextKey(), name: "", stock: "1", photoUrl: null, removePhoto: false },
                      { key: nextKey(), name: "", stock: "1", photoUrl: null, removePhoto: false },
                    ]);
                  }
                }}
              />
              Many choices in one listing (like Notebook 1, Notebook 2, Notebook 3)
            </label>
          </div>

          {!useChoices && (
            <div className="field choices-editor__single">
              <label htmlFor="pe-stock">Quantity available</label>
              <input
                id="pe-stock"
                type="number"
                min={editing ? 0 : 1}
                step="1"
                inputMode="numeric"
                value={singleStock}
                onChange={(e) => setSingleStock(e.target.value)}
                aria-invalid={!!errors.stock}
              />
              {errors.stock && <span className="field__error">{errors.stock}</span>}
            </div>
          )}

          {useChoices && (
            <>
              <p className="field-note">
                Each choice has its own name, quantity, and an optional photo. Buyers pick one choice and a
                quantity before they order. Up to {MAX_CHOICES} choices.
              </p>

              <div className="choice-rows">
                {choices.map((c, i) => {
                  const shownPhoto = c.preview ?? (c.photoUrl ? assetUrl(c.photoUrl) : "");
                  return (
                    <div key={c.key} className="choice-row">
                      <div className="choice-row__photo">
                        {shownPhoto ? (
                          <>
                            <img src={shownPhoto} alt="" />
                            <button
                              type="button"
                              className="choice-row__clear"
                              aria-label={`Remove the photo of choice ${i + 1}`}
                              onClick={() => clearChoicePhoto(c)}
                            >
                              x
                            </button>
                          </>
                        ) : (
                          <label className="choice-row__add" title="Add a photo for this choice">
                            + Photo
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              hidden
                              onChange={(e) => pickChoicePhoto(c.key, e)}
                            />
                          </label>
                        )}
                      </div>
                      <input
                        className="plain-input choice-row__name"
                        type="text"
                        maxLength={60}
                        placeholder={`Choice ${i + 1} name (e.g. Notebook ${i + 1})`}
                        aria-label={`Choice ${i + 1} name`}
                        value={c.name}
                        onChange={(e) => updateChoice(c.key, { name: e.target.value })}
                      />
                      <label className="choice-row__qty">
                        <span>Qty</span>
                        <input
                          className="plain-input"
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          aria-label={`Choice ${i + 1} quantity`}
                          value={c.stock}
                          onChange={(e) => updateChoice(c.key, { stock: e.target.value })}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn-small btn-small--outline"
                        aria-label={`Remove choice ${i + 1}`}
                        disabled={choices.length <= 1}
                        onClick={() => removeChoice(c.key)}
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="choices-editor__actions">
                <button
                  type="button"
                  className="btn-small btn-small--outline"
                  disabled={choices.length >= MAX_CHOICES}
                  onClick={addChoice}
                >
                  Add a choice
                </button>
                <span className="field-note">{choices.length}/{MAX_CHOICES} choices</span>
              </div>

              <div className="quick-add">
                <h3>Add many choices quickly</h3>
                <div className="quick-add__gen">
                  <input
                    className="plain-input"
                    type="text"
                    maxLength={50}
                    placeholder="Name, e.g. Notebook"
                    aria-label="Name to number"
                    value={genPrefix}
                    onChange={(e) => setGenPrefix(e.target.value)}
                  />
                  <label>
                    <span>How many</span>
                    <input
                      className="plain-input"
                      type="number"
                      min="1"
                      max={MAX_CHOICES}
                      value={genCount}
                      onChange={(e) => setGenCount(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Qty each</span>
                    <input
                      className="plain-input"
                      type="number"
                      min="0"
                      value={genStock}
                      onChange={(e) => setGenStock(e.target.value)}
                    />
                  </label>
                  <button type="button" className="btn-small btn-small--outline" onClick={generate}>
                    Create numbered choices
                  </button>
                </div>
                <p className="field-note">Example: Notebook, 3, 5 creates Notebook 1, Notebook 2, Notebook 3 with 5 each.</p>

                <textarea
                  className="quick-add__text"
                  placeholder={"Or type one choice per line. Add a comma and a quantity if you like:\nRed cover, 4\nBlue cover, 2\nGreen cover"}
                  aria-label="Choices, one per line"
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                />
                <button type="button" className="btn-small btn-small--outline" onClick={addFromText}>
                  Add these lines
                </button>
              </div>

              {choiceNote && <p className="field-note">{choiceNote}</p>}
              {errors.variants && <span className="field__error">{errors.variants}</span>}
            </>
          )}
        </div>

        <div className="form-actions">
          <button type="submit" className="btn-small btn-small--solid" disabled={saving}>
            {saving ? "Saving..." : editing ? "Save changes" : "Post product"}
          </button>
          <button type="button" className="btn-small btn-small--outline" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}
