import { Router } from "express";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";

const router = Router();
router.use(requireAuth);

interface OneRow extends RowDataPacket {
  n: string | number | null;
}

interface SalesRow extends RowDataPacket {
  orders_done: string | number;
  units_sold: string | number | null;
  revenue: string | number | null;
}

interface RatingRow extends RowDataPacket {
  avg: string | number | null;
  n: string | number;
}

interface LowRow extends RowDataPacket {
  product_id: number;
  title: string;
  variant_name: string;
  stock: number;
}

async function count(sql: string, params: (string | number)[]): Promise<number> {
  const [rows] = await pool.execute<OneRow[]>(sql, params);
  return Number(rows[0]?.n ?? 0);
}

router.get("/summary", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const activeListings = await count(
      `SELECT COUNT(*) AS n FROM products p JOIN stores s ON s.id = p.store_id
        WHERE s.user_id = ? AND p.status = 'active'`,
      [user.id]
    );
    const unitsInStock = await count(
      `SELECT COALESCE(SUM(v.stock), 0) AS n
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
         JOIN stores s ON s.id = p.store_id
        WHERE s.user_id = ? AND p.status = 'active' AND v.is_active = 1`,
      [user.id]
    );
    const toAccept = await count(
      "SELECT COUNT(*) AS n FROM orders WHERE seller_id = ? AND status = 'pending'",
      [user.id]
    );
    const toHandOver = await count(
      "SELECT COUNT(*) AS n FROM orders WHERE seller_id = ? AND status = 'to_meet_up'",
      [user.id]
    );
    const [sales] = await pool.execute<SalesRow[]>(
      `SELECT COUNT(*) AS orders_done, SUM(quantity) AS units_sold, SUM(price * quantity) AS revenue
         FROM orders WHERE seller_id = ? AND status = 'completed'`,
      [user.id]
    );
    const [ratings] = await pool.execute<RatingRow[]>(
      "SELECT AVG(rating) AS avg, COUNT(*) AS n FROM reviews WHERE seller_id = ? AND is_hidden = 0",
      [user.id]
    );
    const [low] = await pool.execute<LowRow[]>(
      `SELECT p.id AS product_id, p.title, v.name AS variant_name, v.stock
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
         JOIN stores s ON s.id = p.store_id
        WHERE s.user_id = ? AND p.status = 'active' AND v.is_active = 1 AND v.stock <= 2
        ORDER BY v.stock ASC, p.id
        LIMIT 8`,
      [user.id]
    );

    const sale = sales[0];
    const rating = ratings[0];
    res.json({
      activeListings,
      unitsInStock,
      toAccept,
      toHandOver,
      completedOrders: Number(sale?.orders_done ?? 0),
      unitsSold: Number(sale?.units_sold ?? 0),
      revenue: Number(sale?.revenue ?? 0),
      ratingAverage: rating?.avg == null ? null : Number(rating.avg),
      ratingCount: Number(rating?.n ?? 0),
      lowStock: low.map((l) => ({
        productId: l.product_id,
        title: l.title,
        variantName: l.variant_name,
        stock: l.stock,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your seller summary." });
  }
});

export default router;
