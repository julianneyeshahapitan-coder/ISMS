import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import { removeImage, saveImage, singlePhoto } from "../imageUpload.js";

const router = Router();
router.use(requireAuth);

type StoreStatus = "pending" | "active" | "rejected" | "suspended";

interface StoreRow extends RowDataPacket {
  id: number;
  name: string;
  description: string;
  meetup_location: string | null;
  offers_delivery: number;
  status: StoreStatus;
  rejection_reason: string | null;
  logo_url: string | null;
  created_at: Date;
}

interface StoreValues {
  name: string;
  description: string;
  meetupLocation: string;
  offersDelivery: boolean;
}

type ReadResult =
  | { ok: true; value: StoreValues }
  | { ok: false; message: string; field: string };

function toStore(r: StoreRow) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    meetupLocation: r.meetup_location ?? "",
    offersDelivery: Boolean(r.offers_delivery),
    status: r.status,
    rejectionReason: r.rejection_reason,
    logoUrl: r.logo_url,
    createdAt: r.created_at,
  };
}

async function findStore(userId: number): Promise<StoreRow | undefined> {
  const [rows] = await pool.execute<StoreRow[]>(
    `SELECT id, name, description, meetup_location, offers_delivery,
            status, rejection_reason, created_at, logo_url
       FROM stores WHERE user_id = ?`,
    [userId]
  );
  return rows[0];
}

function readInput(body: Record<string, unknown>): ReadResult {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const meetupLocation =
    typeof body.meetupLocation === "string" ? body.meetupLocation.trim() : "";

  if (name.length < 3 || name.length > 60) {
    return { ok: false, message: "Store name must be 3 to 60 characters.", field: "name" };
  }
  if (description.length < 10 || description.length > 500) {
    return {
      ok: false,
      message: "Description must be 10 to 500 characters.",
      field: "description",
    };
  }
  if (meetupLocation.length > 150) {
    return {
      ok: false,
      message: "Meet-up spot must be 150 characters or fewer.",
      field: "meetupLocation",
    };
  }
  return {
    ok: true,
    value: { name, description, meetupLocation, offersDelivery: Boolean(body.offersDelivery) },
  };
}

function isDuplicate(err: unknown): boolean {
  return (err as { code?: string }).code === "ER_DUP_ENTRY";
}

router.get("/", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const row = await findStore(user.id);
    res.json({ store: row ? toStore(row) : null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your store." });
  }
});

router.post("/", async (req, res) => {
  const user = res.locals.user as SessionUser;
  if (user.role !== "student") {
    res.status(403).json({ message: "Only students can open a store." });
    return;
  }
  const parsed = readInput((req.body ?? {}) as Record<string, unknown>);
  if (!parsed.ok) {
    res.status(400).json({ message: parsed.message, field: parsed.field });
    return;
  }
  const v = parsed.value;

  try {
    if (await findStore(user.id)) {
      res.status(409).json({ message: "You already have a store." });
      return;
    }
    await pool.execute<ResultSetHeader>(
      `INSERT INTO stores (user_id, name, description, meetup_location, offers_delivery)
       VALUES (?, ?, ?, ?, ?)`,
      [user.id, v.name, v.description, v.meetupLocation || null, v.offersDelivery ? 1 : 0]
    );
    const row = await findStore(user.id);
    res.status(201).json({ store: row ? toStore(row) : null });
  } catch (err) {
    if (isDuplicate(err)) {
      res.status(409).json({ message: "That store name is already taken.", field: "name" });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not submit your application." });
  }
});

router.put("/", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const parsed = readInput((req.body ?? {}) as Record<string, unknown>);
  if (!parsed.ok) {
    res.status(400).json({ message: parsed.message, field: parsed.field });
    return;
  }
  const v = parsed.value;

  try {
    const existing = await findStore(user.id);
    if (!existing) {
      res.status(404).json({ message: "You have not applied for a store yet." });
      return;
    }
    if (existing.status === "suspended") {
      res.status(403).json({ message: "Your store is suspended. Please message an admin." });
      return;
    }
    // Editing a rejected application sends it back for review.
    const resubmit = existing.status === "rejected";
    await pool.execute<ResultSetHeader>(
      `UPDATE stores
          SET name = ?, description = ?, meetup_location = ?, offers_delivery = ?,
              status = ?, rejection_reason = ?
        WHERE id = ?`,
      [
        v.name,
        v.description,
        v.meetupLocation || null,
        v.offersDelivery ? 1 : 0,
        resubmit ? "pending" : existing.status,
        resubmit ? null : existing.rejection_reason,
        existing.id,
      ]
    );
    const row = await findStore(user.id);
    res.json({ store: row ? toStore(row) : null });
  } catch (err) {
    if (isDuplicate(err)) {
      res.status(409).json({ message: "That store name is already taken.", field: "name" });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not update your store." });
  }
});

router.put(
  "/logo",
  singlePhoto(async (req, res) => {
    const user = res.locals.user as SessionUser;
    if (!req.file) {
      res.status(400).json({ message: "Choose a photo.", field: "photo" });
      return;
    }
    try {
      const store = await findStore(user.id);
      if (!store) {
        res.status(404).json({ message: "You do not have a store yet." });
        return;
      }
      if (store.status === "suspended") {
        res.status(403).json({ message: "Your store is suspended. Please message an admin." });
        return;
      }
      const url = await saveImage(req.file.buffer);
      if (!url) {
        res.status(400).json({ message: "Only JPG, PNG, or WebP photos are allowed.", field: "photo" });
        return;
      }
      await pool.execute<ResultSetHeader>("UPDATE stores SET logo_url = ? WHERE id = ?", [url, store.id]);
      await removeImage(store.logo_url);
      res.json({ logoUrl: url });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Could not save the store logo." });
    }
  })
);

router.delete("/logo", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const store = await findStore(user.id);
    if (!store) {
      res.status(404).json({ message: "You do not have a store yet." });
      return;
    }
    await pool.execute<ResultSetHeader>("UPDATE stores SET logo_url = NULL WHERE id = ?", [store.id]);
    await removeImage(store.logo_url);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not remove the store logo." });
  }
});

interface CatRow extends RowDataPacket {
  id: number;
  name: string;
  product_count: number;
}

const MAX_STORE_CATEGORIES = 20;

function readCategoryName(body: Record<string, unknown>): string | null {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  return name.length >= 2 && name.length <= 40 ? name : null;
}

router.get("/categories", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const store = await findStore(user.id);
    if (!store) {
      res.json([]);
      return;
    }
    const [rows] = await pool.execute<CatRow[]>(
      "SELECT c.id, c.name, " +
        "(SELECT COUNT(*) FROM products p WHERE p.store_category_id = c.id AND p.status <> 'removed') AS product_count " +
        "FROM store_categories c WHERE c.store_id = ? ORDER BY c.name",
      [store.id]
    );
    res.json(rows.map((r) => ({ id: r.id, name: r.name, productCount: Number(r.product_count) })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your categories." });
  }
});

router.post("/categories", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const name = readCategoryName((req.body ?? {}) as Record<string, unknown>);
  if (!name) {
    res.status(400).json({ message: "Category name must be 2 to 40 characters.", field: "name" });
    return;
  }
  try {
    const store = await findStore(user.id);
    if (!store) {
      res.status(404).json({ message: "You do not have a store yet." });
      return;
    }
    const [count] = await pool.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM store_categories WHERE store_id = ?",
      [store.id]
    );
    if (Number(count[0]?.n ?? 0) >= MAX_STORE_CATEGORIES) {
      res.status(400).json({ message: "You can have up to " + MAX_STORE_CATEGORIES + " categories." });
      return;
    }
    const [result] = await pool.execute<ResultSetHeader>(
      "INSERT INTO store_categories (store_id, name) VALUES (?, ?)",
      [store.id, name]
    );
    res.status(201).json({ id: result.insertId, name, productCount: 0 });
  } catch (err) {
    if (isDuplicate(err)) {
      res.status(409).json({ message: "You already have a category with that name.", field: "name" });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not add the category." });
  }
});

router.put("/categories/:id", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = Number(req.params.id);
  const name = readCategoryName((req.body ?? {}) as Record<string, unknown>);
  if (!Number.isInteger(id) || !name) {
    res.status(400).json({ message: "Category name must be 2 to 40 characters.", field: "name" });
    return;
  }
  try {
    const store = await findStore(user.id);
    if (!store) {
      res.status(404).json({ message: "Category not found." });
      return;
    }
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE store_categories SET name = ? WHERE id = ? AND store_id = ?",
      [name, id, store.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Category not found." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    if (isDuplicate(err)) {
      res.status(409).json({ message: "You already have a category with that name.", field: "name" });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not rename the category." });
  }
});

router.delete("/categories/:id", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = Number(req.params.id);
  try {
    const store = await findStore(user.id);
    if (!store || !Number.isInteger(id)) {
      res.status(404).json({ message: "Category not found." });
      return;
    }
    const [result] = await pool.execute<ResultSetHeader>(
      "DELETE FROM store_categories WHERE id = ? AND store_id = ?",
      [id, store.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Category not found." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not delete the category." });
  }
});

interface StoreSearchRow extends RowDataPacket {
  logo_url: string | null;
  id: number;
  name: string;
  description: string;
  product_count: number;
}

router.get("/search", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 60) : "";
  const cleaned = q.replace(/[%_]/g, "");
  if (cleaned.length < 2) {
    res.json([]);
    return;
  }
  try {
    const [rows] = await pool.execute<StoreSearchRow[]>(
      "SELECT s.id, s.name, s.description, s.logo_url, " +
        "(SELECT COUNT(*) FROM products p WHERE p.store_id = s.id AND p.status = 'active') AS product_count " +
        "FROM stores s WHERE s.status = 'active' AND s.name LIKE ? ORDER BY s.name LIMIT 10",
      ["%" + cleaned + "%"]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        logoUrl: r.logo_url,
        productCount: Number(r.product_count),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not search stores." });
  }
});

router.get("/:storeId", async (req, res) => {
  const storeId = Number(req.params.storeId);
  if (!Number.isInteger(storeId)) {
    res.status(404).json({ message: "Store not found." });
    return;
  }
  try {
    const [rows] = await pool.execute<StoreRow[]>(
      "SELECT id, name, description, meetup_location, offers_delivery, status, rejection_reason, created_at, logo_url " +
        "FROM stores WHERE id = ? AND status = 'active'",
      [storeId]
    );
    const r = rows[0];
    if (!r) {
      res.status(404).json({ message: "Store not found." });
      return;
    }
    res.json({
      store: {
        id: r.id,
        name: r.name,
        description: r.description,
        meetupLocation: r.meetup_location ?? "",
        offersDelivery: Boolean(r.offers_delivery),
        logoUrl: r.logo_url,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load this store." });
  }
});

router.get("/:storeId/categories", async (req, res) => {
  const storeId = Number(req.params.storeId);
  if (!Number.isInteger(storeId)) {
    res.status(404).json({ message: "Store not found." });
    return;
  }
  try {
    const [rows] = await pool.execute<CatRow[]>(
      "SELECT c.id, c.name, COUNT(p.id) AS product_count " +
        "FROM store_categories c " +
        "JOIN stores s ON s.id = c.store_id AND s.status = 'active' " +
        "JOIN products p ON p.store_category_id = c.id AND p.status = 'active' " +
        "WHERE c.store_id = ? GROUP BY c.id, c.name ORDER BY c.name",
      [storeId]
    );
    res.json(rows.map((r) => ({ id: r.id, name: r.name, productCount: Number(r.product_count) })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load categories." });
  }
});

export default router;