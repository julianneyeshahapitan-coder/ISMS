import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import { OrderError, createOrder, readVoucherPick } from "../orderService.js";
import type { Fulfillment } from "../orderService.js";

const router = Router();
router.use(requireAuth);

interface CartRow extends RowDataPacket {
  id: number;
  quantity: number;
  variant_id: number;
  variant_name: string;
  stock: number;
  is_active: number;
  product_id: number;
  title: string;
  price: string | number;
  product_status: string;
  store_status: string;
  store_id: number;
  store_name: string;
  offers_delivery: number;
  cover_url: string | null;
}

interface VariantRef extends RowDataPacket {
  stock: number;
  is_active: number;
  product_status: string;
  store_status: string;
  seller_id: number;
}

interface CheckoutRow extends RowDataPacket {
  price: string | number;
  seller_id: number;
  id: number;
  variant_id: number;
  quantity: number;
  title: string;
}

function wholeNumber(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) ? n : NaN;
}

router.get("/", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [rows] = await pool.execute<CartRow[]>(
      `SELECT c.id, c.quantity, v.id AS variant_id, v.name AS variant_name, v.stock, v.is_active,
              p.id AS product_id, p.title, p.price, p.status AS product_status,
              s.status AS store_status, s.id AS store_id, s.name AS store_name,
              s.offers_delivery,
              COALESCE(v.photo_url, (SELECT pp.url FROM product_photos pp
                WHERE pp.product_id = p.id
                ORDER BY pp.sort_order, pp.id LIMIT 1)) AS cover_url
         FROM cart_items c
         JOIN product_variants v ON v.id = c.variant_id
         JOIN products p ON p.id = v.product_id
         JOIN stores s ON s.id = p.store_id
        WHERE c.user_id = ?
        ORDER BY s.id, c.created_at DESC`,
      [user.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        quantity: r.quantity,
        variantId: r.variant_id,
        variantName: r.variant_name,
        stock: r.stock,
        productId: r.product_id,
        title: r.title,
        price: Number(r.price),
        coverUrl: r.cover_url,
        storeId: r.store_id,
        storeName: r.store_name,
        offersDelivery: Boolean(r.offers_delivery),
        available:
          Boolean(r.is_active) && r.product_status === "active" && r.store_status === "active" && r.stock > 0,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your cart." });
  }
});

router.post("/", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const variantId = wholeNumber(body.variantId);
  const quantity = wholeNumber(body.quantity);

  if (!Number.isInteger(variantId) || variantId < 1 || !Number.isInteger(quantity) || quantity < 1) {
    res.status(400).json({ message: "Choose an item and a quantity." });
    return;
  }

  try {
    const [rows] = await pool.execute<VariantRef[]>(
      `SELECT v.stock, v.is_active, p.status AS product_status, s.status AS store_status, s.user_id AS seller_id
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
         JOIN stores s ON s.id = p.store_id
        WHERE v.id = ?`,
      [variantId]
    );
    const info = rows[0];
    if (!info || !info.is_active || info.product_status !== "active" || info.store_status !== "active") {
      res.status(404).json({ message: "This item is not available." });
      return;
    }
    if (info.seller_id === user.id) {
      res.status(403).json({ message: "You cannot add your own item to the cart." });
      return;
    }
    if (info.stock <= 0) {
      res.status(400).json({ message: "Sold out." });
      return;
    }
    const capped = Math.min(quantity, info.stock);
    await pool.execute<ResultSetHeader>(
      `INSERT INTO cart_items (user_id, variant_id, quantity)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = LEAST(quantity + ?, ?)`,
      [user.id, variantId, capped, capped, info.stock]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not add to your cart." });
  }
});

router.put("/:id", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = wholeNumber(req.params.id);
  const quantity = wholeNumber((req.body as Record<string, unknown> | undefined)?.quantity);
  if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1) {
    res.status(400).json({ message: "Invalid quantity." });
    return;
  }
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE cart_items c
         JOIN product_variants v ON v.id = c.variant_id
          SET c.quantity = LEAST(?, GREATEST(v.stock, 1))
        WHERE c.id = ? AND c.user_id = ?`,
      [quantity, id, user.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Cart item not found." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update your cart." });
  }
});

router.delete("/:id", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = wholeNumber(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid item." });
    return;
  }
  try {
    await pool.execute<ResultSetHeader>("DELETE FROM cart_items WHERE id = ? AND user_id = ?", [
      id,
      user.id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not remove the item." });
  }
});

router.post("/checkout", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawIds = Array.isArray(body.itemIds) ? body.itemIds : [];
  const ids = Array.from(new Set(rawIds.map(wholeNumber))).filter((n) => Number.isInteger(n) && n > 0);
  const fulfillment: Fulfillment = body.fulfillment === "delivery" ? "delivery" : "meetup";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 255) : "";

  if (ids.length < 1 || ids.length > 50) {
    res.status(400).json({ message: "Choose the items to check out." });
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Work out the whole checkout first, so the shipping fee and vouchers apply once.
    let subtotal = 0;
    const sellers = new Set<number>();
    for (const itemId of ids) {
      const [pre] = await conn.execute<CheckoutRow[]>(
        "SELECT c.id, c.variant_id, c.quantity, p.title, p.price, " +
          "(SELECT s.user_id FROM stores s WHERE s.id = p.store_id) AS seller_id " +
          "FROM cart_items c JOIN product_variants v ON v.id = c.variant_id " +
          "JOIN products p ON p.id = v.product_id WHERE c.id = ? AND c.user_id = ?",
        [itemId, user.id]
      );
      const row = pre[0];
      if (!row) throw new OrderError("An item in your cart was not found.", 404);
      subtotal += Number(row.price) * row.quantity;
      sellers.add(row.seller_id);
    }
    if (sellers.size > 1) throw new OrderError("Please check out one store at a time.");
    const picks = readVoucherPick(body);
    let first = true;
    const created: number[] = [];
    for (const itemId of ids) {
      const [rows] = await conn.execute<CheckoutRow[]>(
        `SELECT c.id, c.variant_id, c.quantity, p.title
           FROM cart_items c
           JOIN product_variants v ON v.id = c.variant_id
           JOIN products p ON p.id = v.product_id
          WHERE c.id = ? AND c.user_id = ?`,
        [itemId, user.id]
      );
      const item = rows[0];
      if (!item) throw new OrderError("An item in your cart was not found.", 404);
      try {
        created.push(
          await createOrder(conn, {
            buyerId: user.id,
            variantId: item.variant_id,
            quantity: item.quantity,
            fulfillment,
            note,
            ...(first ? { checkout: { subtotal, vouchers: picks } } : {}),
          })
        );
      } catch (err) {
        if (err instanceof OrderError) throw new OrderError(`${item.title}: ${err.message}`, err.status);
        throw err;
      }
      first = false;
      await conn.execute<ResultSetHeader>("DELETE FROM cart_items WHERE id = ?", [itemId]);
    }
    await conn.commit();
    res.status(201).json({ orderIds: created });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    if (err instanceof OrderError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not complete your checkout." });
  } finally {
    conn.release();
  }
});

export default router;