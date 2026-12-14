import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import { OrderError, createOrder } from "../orderService.js";
import type { Fulfillment } from "../orderService.js";

const router = Router();
router.use(requireAuth);

interface OrderListRow extends RowDataPacket {
  id: number;
  product_id: number;
  title: string;
  variant_name: string | null;
  quantity: number;
  price: string | number;
  status: "pending" | "to_meet_up" | "completed" | "cancelled";
  fulfillment: Fulfillment;
  note: string | null;
  seller_confirmed_payment: number;
  buyer_confirmed_receipt: number;
  created_at: Date;
  cover_url: string | null;
  store_name: string;
  buyer_name: string;
  has_review: number;
}

interface OrderRow extends RowDataPacket {
  id: number;
  variant_id: number | null;
  quantity: number;
  buyer_id: number;
  seller_id: number;
  status: "pending" | "to_meet_up" | "completed" | "cancelled";
  seller_confirmed_payment: number;
  buyer_confirmed_receipt: number;
}

// "Buy now": place one order straight from the product page.
router.post("/", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const variantId = Number(body.variantId);
  const quantity = Number(body.quantity);
  const fulfillment: Fulfillment = body.fulfillment === "delivery" ? "delivery" : "meetup";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 255) : "";

  if (!Number.isInteger(variantId) || variantId < 1 || !Number.isInteger(quantity) || quantity < 1) {
    res.status(400).json({ message: "Choose an item and a quantity." });
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const id = await createOrder(conn, { buyerId: user.id, variantId, quantity, fulfillment, note });
    await conn.commit();
    res.status(201).json({ id });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    if (err instanceof OrderError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not place your order." });
  } finally {
    conn.release();
  }
});

router.get("/", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const asSeller = req.query.role === "seller";
  try {
    const [rows] = await pool.execute<OrderListRow[]>(
      `SELECT o.id, o.product_id, p.title, v.name AS variant_name, o.quantity, o.price,
              o.status, o.fulfillment, o.note, o.seller_confirmed_payment,
              o.buyer_confirmed_receipt, o.created_at,
              COALESCE(v.photo_url, (SELECT pp.url FROM product_photos pp
                WHERE pp.product_id = p.id
                ORDER BY pp.sort_order, pp.id LIMIT 1)) AS cover_url,
              s.name AS store_name, b.full_name AS buyer_name,
              EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = o.id) AS has_review
         FROM orders o
         JOIN products p ON p.id = o.product_id
         LEFT JOIN product_variants v ON v.id = o.variant_id
         JOIN stores s ON s.user_id = o.seller_id
         JOIN users b ON b.id = o.buyer_id
        WHERE ${asSeller ? "o.seller_id" : "o.buyer_id"} = ?
        ORDER BY o.created_at DESC
        LIMIT 100`,
      [user.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        productId: r.product_id,
        title: r.title,
        variantName: r.variant_name,
        quantity: r.quantity,
        price: Number(r.price),
        status: r.status,
        fulfillment: r.fulfillment,
        note: r.note,
        sellerConfirmedPayment: Boolean(r.seller_confirmed_payment),
        buyerConfirmedReceipt: Boolean(r.buyer_confirmed_receipt),
        createdAt: r.created_at,
        coverUrl: r.cover_url,
        storeName: r.store_name,
        buyerName: r.buyer_name,
        hasReview: Boolean(r.has_review),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your orders." });
  }
});

// accept (seller) -> confirm_payment (seller) + confirm_receipt (buyer) -> completed. cancel: either side.
router.put("/:id/action", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = Number(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "";

  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid order." });
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute<OrderRow[]>(
      `SELECT id, variant_id, quantity, buyer_id, seller_id, status,
              seller_confirmed_payment, buyer_confirmed_receipt
         FROM orders WHERE id = ? FOR UPDATE`,
      [id]
    );
    const order = rows[0];
    if (!order || (order.buyer_id !== user.id && order.seller_id !== user.id)) {
      throw new OrderError("Order not found.", 404);
    }
    const isSeller = order.seller_id === user.id;
    const isBuyer = order.buyer_id === user.id;

    if (action === "accept") {
      if (!isSeller) throw new OrderError("Only the seller can accept an order.", 403);
      if (order.status !== "pending") throw new OrderError("This order is not waiting for acceptance.");
      await conn.execute<ResultSetHeader>("UPDATE orders SET status = 'to_meet_up' WHERE id = ?", [id]);
    } else if (action === "confirm_payment" || action === "confirm_receipt") {
      const sellerSide = action === "confirm_payment";
      if (sellerSide && !isSeller) throw new OrderError("Only the seller can confirm payment.", 403);
      if (!sellerSide && !isBuyer) throw new OrderError("Only the buyer can confirm receipt.", 403);
      if (order.status !== "to_meet_up") throw new OrderError("The seller must accept the order first.");
      const sellerDone = sellerSide ? 1 : order.seller_confirmed_payment;
      const buyerDone = sellerSide ? order.buyer_confirmed_receipt : 1;
      await conn.execute<ResultSetHeader>(
        `UPDATE orders
            SET seller_confirmed_payment = ?, buyer_confirmed_receipt = ?, status = ?
          WHERE id = ?`,
        [sellerDone, buyerDone, sellerDone && buyerDone ? "completed" : "to_meet_up", id]
      );
    } else if (action === "cancel") {
      if (order.status !== "pending" && order.status !== "to_meet_up") {
        throw new OrderError("This order can no longer be cancelled.");
      }
      await conn.execute<ResultSetHeader>(
        "UPDATE orders SET status = 'cancelled', cancelled_by = ? WHERE id = ?",
        [user.id, id]
      );
      if (order.variant_id !== null) {
        await conn.execute<ResultSetHeader>(
          "UPDATE product_variants SET stock = stock + ? WHERE id = ?",
          [order.quantity, order.variant_id]
        );
      }
    } else {
      throw new OrderError("Unknown action.");
    }

    await conn.commit();
    res.json({ ok: true });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    if (err instanceof OrderError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not update the order." });
  } finally {
    conn.release();
  }
});

export default router;