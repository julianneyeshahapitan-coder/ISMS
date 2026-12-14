import { Router } from "express";
import type { Request, Response } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";

export const UPLOAD_DIR = fileURLToPath(new URL("../uploads", import.meta.url));
mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_PHOTOS = 10;
const MAX_VARIANTS = 50;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_ACTIVE_PER_STORE = 50;
const CONDITIONS = ["brand_new", "like_new", "lightly_used", "used"];
const STATUSES = ["active", "sold", "removed"];

// Photos are kept in memory first so we can check what they really are before saving.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: MAX_PHOTOS + MAX_VARIANTS,
    fields: 20,
    fieldSize: 100_000,
  },
});

const router = Router();
router.use(requireAuth);

interface ProductRow extends RowDataPacket {
  id: number;
  title: string;
  description: string | null;
  price: string | number;
  item_condition: string;
  status: string;
  category_id: number;
  category_name: string;
  store_category_id: number | null;
  store_category_name: string | null;
  cover_url: string | null;
  stock: string | number;
  variant_count: string | number;
  sold_count: string | number;
  rating_avg: string | number | null;
  rating_count: string | number;
  store_id: number;
  store_name: string;
  store_logo_url: string | null;
  store_status: string;
  meetup_location: string | null;
  offers_delivery: number;
  owner_id: number;
  created_at: Date;
}

interface IdNameRow extends RowDataPacket {
  id: number;
  name: string;
}

interface PhotoRow extends RowDataPacket {
  id: number;
  url: string;
}

interface VariantRow extends RowDataPacket {
  id: number;
  name: string;
  stock: number;
  photo_url: string | null;
  is_active: number;
}

interface StoreRef extends RowDataPacket {
  id: number;
  status: string;
}

interface CountRow extends RowDataPacket {
  n: number;
}

interface OwnedRow extends RowDataPacket {
  store_id: number;
  id: number;
  status: string;
}

const SELECT_BASE = `
  SELECT p.id, p.title, p.description, p.price, p.item_condition, p.status,
         p.category_id, c.name AS category_name,
         p.store_category_id, sc.name AS store_category_name,
         (SELECT pp.url FROM product_photos pp
           WHERE pp.product_id = p.id
           ORDER BY pp.sort_order, pp.id LIMIT 1) AS cover_url,
         (SELECT COALESCE(SUM(v.stock), 0) FROM product_variants v
           WHERE v.product_id = p.id AND v.is_active = 1) AS stock,
         (SELECT COUNT(*) FROM product_variants v2
           WHERE v2.product_id = p.id AND v2.is_active = 1) AS variant_count,
         (SELECT COALESCE(SUM(o.quantity), 0) FROM orders o
           WHERE o.product_id = p.id AND o.status = 'completed') AS sold_count,
         (SELECT AVG(r.rating) FROM reviews r
            JOIN orders ro ON ro.id = r.order_id
           WHERE ro.product_id = p.id AND r.is_hidden = 0) AS rating_avg,
         (SELECT COUNT(*) FROM reviews r2
            JOIN orders ro2 ON ro2.id = r2.order_id
           WHERE ro2.product_id = p.id AND r2.is_hidden = 0) AS rating_count,
         p.store_id, s.name AS store_name, s.logo_url AS store_logo_url, s.status AS store_status,
         s.meetup_location, s.offers_delivery, s.user_id AS owner_id, p.created_at
    FROM products p
    JOIN categories c ON c.id = p.category_id
    JOIN stores s ON s.id = p.store_id
    LEFT JOIN store_categories sc ON sc.id = p.store_category_id`;

function toSummary(r: ProductRow) {
  return {
    id: r.id,
    title: r.title,
    price: Number(r.price),
    condition: r.item_condition,
    status: r.status,
    categoryId: r.category_id,
    categoryName: r.category_name,
    storeCategoryId: r.store_category_id,
    storeCategoryName: r.store_category_name,
    coverUrl: r.cover_url,
    storeId: r.store_id,
    storeName: r.store_name,
    storeLogoUrl: r.store_logo_url,
    createdAt: r.created_at,
    stock: Number(r.stock),
    variantCount: Number(r.variant_count),
    soldCount: Number(r.sold_count),
    ratingAverage: r.rating_avg === null ? null : Number(r.rating_avg),
    ratingCount: Number(r.rating_count),
  };
}

// Words shoppers type, and related words to look for as well. Add your own here.
const SYNONYMS: Record<string, string[]> = {
  bag: ["backpack", "schoolbag", "tote", "pouch", "sling", "handbag"],
  backpack: ["bag", "schoolbag"],
  pen: ["ballpen", "ballpoint", "gel", "marker", "fountain", "signing"],
  ballpen: ["pen", "ballpoint"],
  pencil: ["mechanical", "graphite"],
  notebook: ["notepad", "journal", "planner", "spiral", "composition"],
  paper: ["bond", "pad", "sheets", "cardstock"],
  calculator: ["scientific", "casio"],
  uniform: ["polo", "blouse", "pants", "skirt"],
  book: ["textbook", "module", "reviewer"],
  gadget: ["phone", "earphones", "headphones", "charger", "powerbank", "tablet"],
  laptop: ["chromebook"],
  highlighter: ["marker", "stabilo"],
  folder: ["envelope", "binder", "organizer", "clearbook"],
  art: ["paint", "brush", "sketch", "crayons", "watercolor"],
};

// Every typed word must match, and each word can match any of its related words.
function searchGroups(raw: string): string[][] {
  const words = raw
    .toLowerCase()
    .replace(/[%_]/g, " ")
    .split(" ")
    .filter((w) => w.length >= 2)
    .slice(0, 5);
  return words.map((w) => {
    const stem = w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w;
    const alts = new Set<string>([w, stem]);
    for (const key of [w, stem]) {
      for (const s of SYNONYMS[key] ?? []) alts.add(s);
    }
    return Array.from(alts).slice(0, 12);
  });
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function bad(res: Response, message: string, field?: string): void {
  res.status(400).json({ message, field });
}

// Look at the first bytes of the file to see what it really is.
export function detectImage(buf: Buffer): "jpg" | "png" | "webp" | null {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 12 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "png";
  }
  if (
    buf.length > 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

class InputError extends Error {
  field?: string;

  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

function isDuplicate(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "ER_DUP_ENTRY";
}

/* ---------- Files ---------- */

type UploadedFiles = { photos?: Express.Multer.File[]; variantPhotos?: Express.Multer.File[] };

interface CheckedFile {
  file: Express.Multer.File;
  ext: string;
}

function checkFiles(files: Express.Multer.File[] | undefined, field: string): CheckedFile[] {
  const out: CheckedFile[] = [];
  for (const file of files ?? []) {
    const ext = detectImage(file.buffer);
    if (!ext) throw new InputError("Only JPG, PNG, or WebP photos are allowed.", field);
    out.push({ file, ext });
  }
  return out;
}

// Saves a photo to disk and returns its public path. The caller remembers it so it can be cleaned up on failure.
async function saveFile(item: CheckedFile, written: string[]): Promise<string> {
  const name = `${randomUUID()}.${item.ext}`;
  await writeFile(path.join(UPLOAD_DIR, name), item.file.buffer);
  written.push(name);
  return `/uploads/${name}`;
}

async function removeFiles(urls: (string | null | undefined)[]): Promise<void> {
  await Promise.all(
    urls
      .filter((u): u is string => Boolean(u) && u!.startsWith("/uploads/"))
      .map((u) => unlink(path.join(UPLOAD_DIR, path.basename(u))).catch(() => undefined))
  );
}

/* ---------- Reading the form ---------- */

interface ProductFields {
  title: string;
  description: string;
  price: number;
  categoryId: number;
  storeCategoryId: number | null;
  condition: string;
}

function readFields(body: Record<string, unknown>): ProductFields {
  const title = text(body.title);
  const description = text(body.description);
  const price = Math.round(Number(text(body.price)) * 100) / 100;
  const categoryId = Number(body.categoryId);
  const condition = text(body.condition);

  if (title.length < 3 || title.length > 120) throw new InputError("Title must be 3 to 120 characters.", "title");
  if (description.length < 10 || description.length > 2000) {
    throw new InputError("Description must be 10 to 2000 characters.", "description");
  }
  if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) {
    throw new InputError("Enter a price above 0 and up to 1,000,000.", "price");
  }
  if (!Number.isInteger(categoryId) || categoryId < 1) throw new InputError("Choose a category.", "categoryId");
  if (!CONDITIONS.includes(condition)) throw new InputError("Choose the item's condition.", "condition");
  const rawSc = text(body.storeCategoryId);
  const storeCategoryId = rawSc === "" ? null : Number(rawSc);
  if (storeCategoryId !== null && (!Number.isInteger(storeCategoryId) || storeCategoryId < 1)) {
    throw new InputError("Invalid store category.", "storeCategoryId");
  }
  return { title, description, price, categoryId, storeCategoryId, condition };
}

interface VariantInput {
  id: number | null;
  name: string;
  stock: number;
  photoKey: number | null;
  removePhoto: boolean;
}

// A listing is either one item with a quantity, or a list of choices (like "Notebook 1", "Notebook 2") with a quantity each.
function readVariants(body: Record<string, unknown>, requireStock: boolean): VariantInput[] {
  const raw = text(body.variants);
  if (!raw) {
    const stock = Number(text(body.stock) || "1");
    if (!Number.isInteger(stock) || stock < (requireStock ? 1 : 0) || stock > 9999) {
      throw new InputError(
        requireStock ? "Enter how many you have (1 to 9999)." : "Enter how many you have (0 to 9999).",
        "stock"
      );
    }
    return [{ id: null, name: "Standard", stock, photoKey: null, removePhoto: false }];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InputError("Could not read the choices.", "variants");
  }
  if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > MAX_VARIANTS) {
    throw new InputError(`Add 1 to ${MAX_VARIANTS} choices.`, "variants");
  }

  const seen = new Set<string>();
  const out: VariantInput[] = [];
  let total = 0;
  for (const item of parsed) {
    const v = (item ?? {}) as Record<string, unknown>;
    const name = typeof v.name === "string" ? v.name.trim() : "";
    const stock = Number(v.stock);
    if (name.length < 1 || name.length > 60) {
      throw new InputError("Each choice needs a name (up to 60 characters).", "variants");
    }
    if (seen.has(name.toLowerCase())) throw new InputError("Choice names must all be different.", "variants");
    if (!Number.isInteger(stock) || stock < 0 || stock > 9999) {
      throw new InputError("Stock must be a whole number from 0 to 9999.", "variants");
    }
    const id = v.id === undefined || v.id === null ? null : Number(v.id);
    if (id !== null && (!Number.isInteger(id) || id < 1)) throw new InputError("Invalid choice.", "variants");
    const photoKey = v.photoKey === undefined || v.photoKey === null ? null : Number(v.photoKey);
    if (photoKey !== null && (!Number.isInteger(photoKey) || photoKey < 0)) {
      throw new InputError("Invalid choice photo.", "variants");
    }
    seen.add(name.toLowerCase());
    total += stock;
    out.push({ id, name, stock, photoKey, removePhoto: v.removePhoto === true });
  }
  if (requireStock && total < 1) throw new InputError("At least one choice needs stock.", "variants");
  return out;
}

// "photoOrder" lists the gallery photos in the order the seller wants them:
// a number is a photo that already exists, and "n0", "n1" ... are the newly uploaded photos.
function readPhotoOrder(body: Record<string, unknown>, uploaded: number): (number | string)[] {
  const raw = text(body.photoOrder);
  let tokens: unknown;
  if (!raw) {
    tokens = Array.from({ length: uploaded }, (_, i) => `n${i}`);
  } else {
    try {
      tokens = JSON.parse(raw);
    } catch {
      throw new InputError("Could not read the photo order.", "photos");
    }
  }
  if (!Array.isArray(tokens)) throw new InputError("Could not read the photo order.", "photos");
  if (tokens.length < 1) throw new InputError("Add at least one photo.", "photos");
  if (tokens.length > MAX_PHOTOS) throw new InputError(`You can add up to ${MAX_PHOTOS} photos.`, "photos");
  const seen = new Set<string>();
  const out: (number | string)[] = [];
  for (const t of tokens) {
    const key = String(t);
    if (seen.has(key)) throw new InputError("Duplicate photo.", "photos");
    seen.add(key);
    if (typeof t === "number" && Number.isInteger(t) && t > 0) {
      out.push(t);
    } else if (typeof t === "string" && /^n\d{1,2}$/.test(t) && Number(t.slice(1)) < uploaded) {
      out.push(t);
    } else {
      throw new InputError("Invalid photo.", "photos");
    }
  }
  return out;
}

/* ---------- Reading ---------- */

router.get("/categories", async (_req, res) => {
  try {
    const [rows] = await pool.execute<IdNameRow[]>("SELECT id, name FROM categories ORDER BY id");
    res.json(rows.map((r) => ({ id: r.id, name: r.name })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load categories." });
  }
});

router.get("/mine", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [rows] = await pool.execute<ProductRow[]>(
      `${SELECT_BASE}
        WHERE s.user_id = ? AND p.status <> 'removed'
        ORDER BY p.created_at DESC
        LIMIT 200`,
      [user.id]
    );
    res.json(rows.map(toSummary));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your products." });
  }
});

router.get("/", async (req, res) => {
  const where = ["p.status = 'active'", "s.status = 'active'"];
  const params: (string | number)[] = [];
  const storeId = Number(req.query.storeId);
  if (Number.isInteger(storeId) && storeId > 0) {
    where.push("p.store_id = ?");
    params.push(storeId);
  }
  const q = typeof req.query.q === "string" ? req.query.q : "";
  for (const group of searchGroups(q)) {
    const parts: string[] = [];
    for (const alt of group) {
      parts.push("(p.title LIKE ? OR p.description LIKE ? OR c.name LIKE ? OR sc.name LIKE ? OR s.name LIKE ?)");
      const like = "%" + alt + "%";
      params.push(like, like, like, like, like);
    }
    where.push("(" + parts.join(" OR ") + ")");
  }
  const scId = Number(req.query.storeCategoryId);
  if (Number.isInteger(scId) && scId > 0) {
    where.push("p.store_category_id = ?");
    params.push(scId);
  }
  try {
    const [rows] = await pool.execute<ProductRow[]>(
      `${SELECT_BASE}
        WHERE ${where.join(" AND ")}
        ORDER BY p.created_at DESC
        LIMIT 100`,
      params
    );
    res.json(rows.map(toSummary));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load listings." });
  }
});

router.get("/:id", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(404).json({ message: "Product not found." });
    return;
  }
  try {
    const [rows] = await pool.execute<ProductRow[]>(`${SELECT_BASE} WHERE p.id = ?`, [id]);
    const row = rows[0];
    const visible =
      row !== undefined &&
      ((row.status === "active" && row.store_status === "active") || row.owner_id === user.id);
    if (!row || !visible) {
      res.status(404).json({ message: "Product not found." });
      return;
    }
    const [photos] = await pool.execute<PhotoRow[]>(
      "SELECT id, url FROM product_photos WHERE product_id = ? ORDER BY sort_order, id",
      [id]
    );
    const [variants] = await pool.execute<VariantRow[]>(
      `SELECT id, name, stock, photo_url, is_active
         FROM product_variants WHERE product_id = ? AND is_active = 1
        ORDER BY sort_order, id`,
      [id]
    );
    res.json({
      ...toSummary(row),
      description: row.description ?? "",
      photos: photos.map((p) => p.url),
      photoItems: photos.map((p) => ({ id: p.id, url: p.url })),
      meetupLocation: row.meetup_location ?? "",
      offersDelivery: Boolean(row.offers_delivery),
      variants: variants.map((v) => ({
        id: v.id,
        name: v.name,
        stock: v.stock,
        photoUrl: v.photo_url,
      })),
      isOwner: row.owner_id === user.id,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load this product." });
  }
});

/* ---------- Adding a product ---------- */

async function checkStoreCategory(conn: PoolConnection, storeId: number, id: number | null): Promise<void> {
  if (id === null) return;
  const [rows] = await conn.execute<IdNameRow[]>(
    "SELECT id, name FROM store_categories WHERE id = ? AND store_id = ?",
    [id, storeId]
  );
  if (!rows[0]) throw new InputError("That store category does not exist.", "storeCategoryId");
}

async function handleCreate(req: Request, res: Response): Promise<void> {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const files = (req.files ?? {}) as UploadedFiles;
  const written: string[] = [];
  const conn = await pool.getConnection();
  try {
    const fields = readFields(body);
    const variants = readVariants(body, true);
    const galleryFiles = checkFiles(files.photos, "photos");
    const variantFiles = checkFiles(files.variantPhotos, "variants");
    const order = readPhotoOrder(body, galleryFiles.length);
    if (order.some((t) => typeof t === "number")) throw new InputError("Invalid photo.", "photos");
    for (const v of variants) {
      if (v.photoKey !== null && v.photoKey >= variantFiles.length) {
        throw new InputError("Invalid choice photo.", "variants");
      }
    }

    const [stores] = await conn.execute<StoreRef[]>(
      "SELECT id, status FROM stores WHERE user_id = ?",
      [user.id]
    );
    const store = stores[0];
    if (!store || store.status !== "active") {
      res.status(403).json({ message: "Your store must be open before you can add products." });
      return;
    }
    const [counts] = await conn.execute<CountRow[]>(
      "SELECT COUNT(*) AS n FROM products WHERE store_id = ? AND status = 'active'",
      [store.id]
    );
    if (Number(counts[0]?.n ?? 0) >= MAX_ACTIVE_PER_STORE) {
      res.status(400).json({
        message: `You already have ${MAX_ACTIVE_PER_STORE} active listings. Mark some as sold or remove them first.`,
      });
      return;
    }
    const [cats] = await conn.execute<IdNameRow[]>("SELECT id, name FROM categories WHERE id = ?", [
      fields.categoryId,
    ]);
    if (!cats[0]) throw new InputError("That category does not exist.", "categoryId");
    await checkStoreCategory(conn, store.id, fields.storeCategoryId);

    const galleryUrls: string[] = [];
    for (const token of order) {
      const item = galleryFiles[Number(String(token).slice(1))];
      if (item) galleryUrls.push(await saveFile(item, written));
    }
    const variantUrls: string[] = [];
    for (const item of variantFiles) variantUrls.push(await saveFile(item, written));

    await conn.beginTransaction();
    const [inserted] = await conn.execute<ResultSetHeader>(
      `INSERT INTO products (store_id, category_id, store_category_id, title, description, price, item_condition)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [store.id, fields.categoryId, fields.storeCategoryId, fields.title, fields.description, fields.price, fields.condition]
    );
    for (let i = 0; i < galleryUrls.length; i++) {
      await conn.execute<ResultSetHeader>(
        "INSERT INTO product_photos (product_id, url, sort_order) VALUES (?, ?, ?)",
        [inserted.insertId, galleryUrls[i], i]
      );
    }
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      if (!v) continue;
      await conn.execute<ResultSetHeader>(
        `INSERT INTO product_variants (product_id, name, stock, photo_url, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
        [inserted.insertId, v.name, v.stock, v.photoKey === null ? null : (variantUrls[v.photoKey] ?? null), i]
      );
    }
    await conn.commit();
    res.status(201).json({ id: inserted.insertId });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    await removeFiles(written.map((n) => `/uploads/${n}`));
    if (err instanceof InputError) {
      bad(res, err.message, err.field);
    } else if (isDuplicate(err)) {
      bad(res, "Choice names must all be different.", "variants");
    } else {
      console.error(err);
      res.status(500).json({ message: "Could not save your product." });
    }
  } finally {
    conn.release();
  }
}

/* ---------- Editing a product ---------- */

async function applyEdit(
  conn: PoolConnection,
  productId: number,
  fields: ProductFields,
  order: (number | string)[],
  newGalleryUrls: Map<string, string>,
  variants: VariantInput[],
  variantUrls: string[],
  trash: string[]
): Promise<void> {
  await conn.execute<ResultSetHeader>(
    `UPDATE products
        SET title = ?, description = ?, price = ?, category_id = ?, store_category_id = ?, item_condition = ?
      WHERE id = ?`,
    [fields.title, fields.description, fields.price, fields.categoryId, fields.storeCategoryId, fields.condition, productId]
  );

  // Gallery: remove what was taken out, then number the rest in the chosen order.
  const [photos] = await conn.execute<PhotoRow[]>(
    "SELECT id, url FROM product_photos WHERE product_id = ? FOR UPDATE",
    [productId]
  );
  const existing = new Map(photos.map((p) => [p.id, p.url] as const));
  for (const token of order) {
    if (typeof token === "number" && !existing.has(token)) throw new InputError("Invalid photo.", "photos");
  }
  const keep = new Set(order.filter((t): t is number => typeof t === "number"));
  for (const p of photos) {
    if (!keep.has(p.id)) {
      await conn.execute<ResultSetHeader>("DELETE FROM product_photos WHERE id = ?", [p.id]);
      trash.push(p.url);
    }
  }
  for (let i = 0; i < order.length; i++) {
    const token = order[i];
    if (typeof token === "number") {
      await conn.execute<ResultSetHeader>("UPDATE product_photos SET sort_order = ? WHERE id = ?", [i, token]);
    } else {
      const url = newGalleryUrls.get(token);
      if (url) {
        await conn.execute<ResultSetHeader>(
          "INSERT INTO product_photos (product_id, url, sort_order) VALUES (?, ?, ?)",
          [productId, url, i]
        );
      }
    }
  }

  // Choices
  const [current] = await conn.execute<VariantRow[]>(
    "SELECT id, name, stock, photo_url, is_active FROM product_variants WHERE product_id = ? FOR UPDATE",
    [productId]
  );
  const byId = new Map(current.map((v) => [v.id, v] as const));
  const byName = new Map(current.map((v) => [v.name.toLowerCase(), v] as const));
  const keptIds = new Set<number>();

  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    if (!v) continue;
    const newPhoto = v.photoKey === null ? undefined : variantUrls[v.photoKey];
    let target = v.id !== null ? byId.get(v.id) : undefined;
    if (v.id !== null && (!target || !target.is_active)) throw new InputError("Invalid choice.", "variants");
    // A removed choice with the same name comes back instead of clashing.
    if (!target) {
      const sameName = byName.get(v.name.toLowerCase());
      if (sameName && !sameName.is_active && !keptIds.has(sameName.id)) target = sameName;
    }

    if (target) {
      keptIds.add(target.id);
      let photo: string | null = target.photo_url;
      if (newPhoto) {
        if (target.photo_url) trash.push(target.photo_url);
        photo = newPhoto;
      } else if (v.removePhoto && target.photo_url) {
        trash.push(target.photo_url);
        photo = null;
      }
      await conn.execute<ResultSetHeader>(
        `UPDATE product_variants
            SET name = ?, stock = ?, photo_url = ?, sort_order = ?, is_active = 1
          WHERE id = ?`,
        [v.name, v.stock, photo, i, target.id]
      );
    } else {
      await conn.execute<ResultSetHeader>(
        `INSERT INTO product_variants (product_id, name, stock, photo_url, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
        [productId, v.name, v.stock, newPhoto ?? null, i]
      );
    }
  }

  // Choices the seller took out: deleted, or just hidden when an order already uses them.
  for (const old of current) {
    if (!old.is_active || keptIds.has(old.id)) continue;
    const [used] = await conn.execute<CountRow[]>(
      "SELECT COUNT(*) AS n FROM orders WHERE variant_id = ?",
      [old.id]
    );
    if (Number(used[0]?.n ?? 0) > 0) {
      await conn.execute<ResultSetHeader>(
        "UPDATE product_variants SET is_active = 0, stock = 0 WHERE id = ?",
        [old.id]
      );
      await conn.execute<ResultSetHeader>("DELETE FROM cart_items WHERE variant_id = ?", [old.id]);
    } else {
      await conn.execute<ResultSetHeader>("DELETE FROM product_variants WHERE id = ?", [old.id]);
      if (old.photo_url) trash.push(old.photo_url);
    }
  }

  // Cart quantities cannot be higher than the new stock.
  await conn.execute<ResultSetHeader>(
    `UPDATE cart_items c JOIN product_variants v ON v.id = c.variant_id
        SET c.quantity = GREATEST(LEAST(c.quantity, v.stock), 1)
      WHERE v.product_id = ? AND v.stock > 0`,
    [productId]
  );
}

async function handleEdit(req: Request, res: Response): Promise<void> {
  const user = res.locals.user as SessionUser;
  const productId = Number(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const files = (req.files ?? {}) as UploadedFiles;
  const written: string[] = [];
  const trash: string[] = [];

  if (!Number.isInteger(productId)) {
    res.status(404).json({ message: "Product not found." });
    return;
  }

  const conn = await pool.getConnection();
  try {
    const fields = readFields(body);
    const variants = readVariants(body, false);
    const galleryFiles = checkFiles(files.photos, "photos");
    const variantFiles = checkFiles(files.variantPhotos, "variants");
    const order = readPhotoOrder(body, galleryFiles.length);
    for (const v of variants) {
      if (v.photoKey !== null && v.photoKey >= variantFiles.length) {
        throw new InputError("Invalid choice photo.", "variants");
      }
    }

    const [owned] = await conn.execute<OwnedRow[]>(
      `SELECT p.id, p.status, p.store_id
         FROM products p JOIN stores s ON s.id = p.store_id
        WHERE p.id = ? AND s.user_id = ?`,
      [productId, user.id]
    );
    if (!owned[0] || owned[0].status === "removed") {
      res.status(404).json({ message: "Product not found." });
      return;
    }
    const [cats] = await conn.execute<IdNameRow[]>("SELECT id, name FROM categories WHERE id = ?", [
      fields.categoryId,
    ]);
    if (!cats[0]) throw new InputError("That category does not exist.", "categoryId");
    await checkStoreCategory(conn, owned[0]?.store_id ?? 0, fields.storeCategoryId);

    // Only photos that are actually used get saved.
    const newGalleryUrls = new Map<string, string>();
    for (const token of order) {
      if (typeof token === "string") {
        const item = galleryFiles[Number(token.slice(1))];
        if (item) newGalleryUrls.set(token, await saveFile(item, written));
      }
    }
    const variantUrls: string[] = [];
    for (const item of variantFiles) variantUrls.push(await saveFile(item, written));

    await conn.beginTransaction();
    await applyEdit(conn, productId, fields, order, newGalleryUrls, variants, variantUrls, trash);
    await conn.commit();
    await removeFiles(trash);
    res.json({ ok: true });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    await removeFiles(written.map((n) => `/uploads/${n}`));
    if (err instanceof InputError) {
      bad(res, err.message, err.field);
    } else if (isDuplicate(err)) {
      bad(res, "Choice names must all be different.", "variants");
    } else {
      console.error(err);
      res.status(500).json({ message: "Could not save your changes." });
    }
  } finally {
    conn.release();
  }
}

function withUploads(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    upload.fields([
      { name: "photos", maxCount: MAX_PHOTOS },
      { name: "variantPhotos", maxCount: MAX_VARIANTS },
    ])(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          bad(res, "Each photo must be 5 MB or smaller.", "photos");
        } else if (err instanceof multer.MulterError) {
          bad(res, `You can add up to ${MAX_PHOTOS} photos and ${MAX_VARIANTS} choice photos.`, "photos");
        } else {
          bad(res, "Could not read the upload.", "photos");
        }
        return;
      }
      void handler(req, res);
    });
  };
}

router.post("/", withUploads(handleCreate));
router.put("/:id", withUploads(handleEdit));

/* ---------- Sold / relist / remove ---------- */

router.put("/:id/status", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = Number(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const status = text(body.status);

  if (!Number.isInteger(id) || !STATUSES.includes(status)) {
    res.status(400).json({ message: "Invalid request." });
    return;
  }
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE products p
         JOIN stores s ON s.id = p.store_id
          SET p.status = ?
        WHERE p.id = ? AND s.user_id = ? AND p.status <> 'removed'`,
      [status, id, user.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Product not found." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update the product." });
  }
});

export default router;
