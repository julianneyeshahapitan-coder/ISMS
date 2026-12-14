import { Router } from "express";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";

// Public. No login is needed, because this feeds the About page on the login screen.
const router = Router();

interface CountsRow extends RowDataPacket {
  students: number;
  stores: number;
  products: number;
}

interface ProductRow extends RowDataPacket {
  id: number;
  title: string;
  price: string | number;
  cover_url: string | null;
  store_name: string;
}

interface SummaryRow extends RowDataPacket {
  n: number;
  avg: string | number | null;
}

interface DistRow extends RowDataPacket {
  rating: number;
  n: number;
}

interface ReviewRow extends RowDataPacket {
  rating: number;
  comment: string;
  full_name: string;
  updated_at: Date;
}

// Shows "Maria D." instead of the full name.
function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  const first = parts[0] ?? "Student";
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  return last ? first + " " + last.charAt(0).toUpperCase() + "." : first;
}

router.get("/", async (_req, res) => {
  try {
    const [counts] = await pool.execute<CountsRow[]>(
      `SELECT
         (SELECT COUNT(*) FROM users WHERE role = 'student' AND status = 'active') AS students,
         (SELECT COUNT(*) FROM stores WHERE status = 'active') AS stores,
         (SELECT COUNT(*) FROM products p JOIN stores s ON s.id = p.store_id
           WHERE p.status = 'active' AND s.status = 'active') AS products`
    );
    const [products] = await pool.execute<ProductRow[]>(
      `SELECT p.id, p.title, p.price, s.name AS store_name,
              (SELECT pp.url FROM product_photos pp
                WHERE pp.product_id = p.id ORDER BY pp.sort_order, pp.id LIMIT 1) AS cover_url
         FROM products p JOIN stores s ON s.id = p.store_id
        WHERE p.status = 'active' AND s.status = 'active'
          AND EXISTS (SELECT 1 FROM product_photos x WHERE x.product_id = p.id)
        ORDER BY RAND() LIMIT 8`
    );
    const [summary] = await pool.execute<SummaryRow[]>(
      "SELECT COUNT(*) AS n, AVG(rating) AS avg FROM platform_ratings"
    );
    const [dist] = await pool.execute<DistRow[]>(
      "SELECT rating, COUNT(*) AS n FROM platform_ratings GROUP BY rating"
    );
    const [reviews] = await pool.execute<ReviewRow[]>(
      `SELECT r.rating, r.comment, r.updated_at, u.full_name
         FROM platform_ratings r JOIN users u ON u.id = r.user_id
        WHERE r.comment IS NOT NULL AND r.comment <> '' AND u.status = 'active'
        ORDER BY r.updated_at DESC LIMIT 6`
    );

    const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    for (const row of dist) distribution[String(row.rating)] = Number(row.n);

    res.setHeader("Cache-Control", "no-store");
    res.json({
      stats: {
        students: Number(counts[0]?.students ?? 0),
        stores: Number(counts[0]?.stores ?? 0),
        products: Number(counts[0]?.products ?? 0),
      },
      products: products.map((p) => ({
        id: p.id,
        title: p.title,
        price: Number(p.price),
        coverUrl: p.cover_url,
        storeName: p.store_name,
      })),
      ratings: {
        count: Number(summary[0]?.n ?? 0),
        average: summary[0]?.avg == null ? null : Number(summary[0].avg),
        distribution,
        recent: reviews.map((r) => ({
          rating: r.rating,
          comment: r.comment,
          name: shortName(r.full_name),
          updatedAt: r.updated_at,
        })),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load the About page." });
  }
});

export default router;
