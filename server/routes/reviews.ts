import { Router } from "express";
import type { Request, Response } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import { UPLOAD_DIR, detectImage } from "./products.js";
import { nameOf, notify } from "../notify.js";

const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS, fields: 10, fieldSize: 10_000 },
});

const router = Router();
router.use(requireAuth);

interface ReviewRow extends RowDataPacket {
  id: number;
  rating: number;
  comment: string | null;
  created_at: Date;
  full_name: string;
  variant_name: string | null;
}

interface DistRow extends RowDataPacket {
  rating: number;
  n: number;
}

interface PhotoRow extends RowDataPacket {
  review_id: number;
  url: string;
}

interface ReviewableRow extends RowDataPacket {
  id: number;
  quantity: number;
  variant_name: string | null;
}

interface OrderCheckRow extends RowDataPacket {
  id: number;
  buyer_id: number;
  seller_id: number;
  status: string;
  buyer_confirmed_receipt: number;
}

// Shows "Julianne H." instead of the full name.
function publicName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0] ?? "Student";
  if (parts.length < 2) return first;
  const last = parts[parts.length - 1] ?? "";
  return `${first} ${last.charAt(0).toUpperCase()}.`;
}

function bad(res: Response, message: string, field?: string): void {
  res.status(400).json({ message, field });
}

router.get("/product/:id", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId)) {
    res.status(404).json({ message: "Product not found." });
    return;
  }
  try {
    const [rows] = await pool.execute<ReviewRow[]>(
      `SELECT r.id, r.rating, r.comment, r.created_at, u.full_name, v.name AS variant_name
         FROM reviews r
         JOIN orders o ON o.id = r.order_id
         LEFT JOIN product_variants v ON v.id = o.variant_id
         JOIN users u ON u.id = r.buyer_id
        WHERE o.product_id = ? AND r.is_hidden = 0
        ORDER BY r.created_at DESC
        LIMIT 100`,
      [productId]
    );
    const [dist] = await pool.execute<DistRow[]>(
      `SELECT r.rating, COUNT(*) AS n
         FROM reviews r
         JOIN orders o ON o.id = r.order_id
        WHERE o.product_id = ? AND r.is_hidden = 0
        GROUP BY r.rating`,
      [productId]
    );

    const photosByReview = new Map<number, string[]>();
    if (rows.length > 0) {
      const [photoRows] = await pool.query<PhotoRow[]>(
        "SELECT review_id, url FROM review_photos WHERE review_id IN (?) ORDER BY id",
        [rows.map((r) => r.id)]
      );
      for (const p of photoRows) {
        const list = photosByReview.get(p.review_id) ?? [];
        list.push(p.url);
        photosByReview.set(p.review_id, list);
      }
    }

    const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    let count = 0;
    let sum = 0;
    for (const d of dist) {
      distribution[String(d.rating)] = Number(d.n);
      count += Number(d.n);
      sum += Number(d.n) * d.rating;
    }

    // A buyer can review each order once, as soon as they confirm the item arrived.
    const [reviewable] = await pool.execute<ReviewableRow[]>(
      `SELECT o.id, o.quantity, v.name AS variant_name
         FROM orders o
         LEFT JOIN product_variants v ON v.id = o.variant_id
         LEFT JOIN reviews r ON r.order_id = o.id
        WHERE o.product_id = ? AND o.buyer_id = ? AND o.buyer_confirmed_receipt = 1
          AND o.status <> 'cancelled' AND r.id IS NULL
        ORDER BY o.id`,
      [productId, user.id]
    );

    res.json({
      count,
      average: count > 0 ? sum / count : null,
      distribution,
      reviews: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment ?? "",
        reviewer: publicName(r.full_name),
        createdAt: r.created_at,
        photos: photosByReview.get(r.id) ?? [],
        variantName: r.variant_name && r.variant_name !== "Standard" ? r.variant_name : null,
      })),
      reviewableOrders: reviewable.map((o) => ({
        orderId: o.id,
        quantity: o.quantity,
        variantName: o.variant_name && o.variant_name !== "Standard" ? o.variant_name : null,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load reviews." });
  }
});

async function handleCreate(req: Request, res: Response): Promise<void> {
  const user = res.locals.user as SessionUser;
  const files = (req.files ?? []) as Express.Multer.File[];
  const body = (req.body ?? {}) as Record<string, unknown>;
  const orderId = Number(body.orderId);
  const rating = Number(body.rating);
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";

  if (!Number.isInteger(orderId) || orderId < 1) {
    bad(res, "Choose an order to review.");
    return;
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    bad(res, "Choose a rating from 1 to 5 stars.", "rating");
    return;
  }
  if (comment.length > 1000) {
    bad(res, "Comment must be 1000 characters or fewer.", "comment");
    return;
  }

  const accepted: { file: Express.Multer.File; ext: string }[] = [];
  for (const file of files) {
    const ext = detectImage(file.buffer);
    if (!ext) {
      bad(res, "Only JPG, PNG, or WebP photos are allowed.", "photos");
      return;
    }
    accepted.push({ file, ext });
  }

  const written: string[] = [];
  const conn = await pool.getConnection();
  try {
    const [orders] = await conn.execute<OrderCheckRow[]>(
      "SELECT id, buyer_id, seller_id, status, buyer_confirmed_receipt FROM orders WHERE id = ?",
      [orderId]
    );
    const order = orders[0];
    if (!order || order.buyer_id !== user.id) {
      res.status(404).json({ message: "Order not found." });
      return;
    }
    if (order.status === "cancelled" || !order.buyer_confirmed_receipt) {
      res.status(400).json({ message: "You can review an item after you confirm that you received it." });
      return;
    }

    for (const item of accepted) {
      const name = `${randomUUID()}.${item.ext}`;
      await writeFile(path.join(UPLOAD_DIR, name), item.file.buffer);
      written.push(name);
    }

    await conn.beginTransaction();
    const [inserted] = await conn.execute<ResultSetHeader>(
      `INSERT INTO reviews (order_id, buyer_id, seller_id, rating, comment)
       VALUES (?, ?, ?, ?, ?)`,
      [order.id, user.id, order.seller_id, rating, comment || null]
    );
    for (const name of written) {
      await conn.execute<ResultSetHeader>(
        "INSERT INTO review_photos (review_id, url) VALUES (?, ?)",
        [inserted.insertId, `/uploads/${name}`]
      );
    }
    const [prod] = await conn.execute<(RowDataPacket & { id: number; title: string })[]>(
      "SELECT p.id, p.title FROM orders o JOIN products p ON p.id = o.product_id WHERE o.id = ?",
      [order.id]
    );
    const who = await nameOf(conn, user.id);
    await notify(
      conn,
      order.seller_id,
      "review",
      `New ${rating}-star review`,
      `${who} reviewed ${prod[0]?.title ?? "your item"}${comment ? `: "${comment.slice(0, 80)}"` : ""}`,
      `/product/${prod[0]?.id ?? 0}#reviews`
    );
    await conn.commit();
    res.status(201).json({ id: inserted.insertId });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    await Promise.all(written.map((n) => unlink(path.join(UPLOAD_DIR, n)).catch(() => undefined)));
    if ((err as { code?: string }).code === "ER_DUP_ENTRY") {
      res.status(409).json({ message: "You already reviewed this order." });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not save your review." });
  } finally {
    conn.release();
  }
}

router.post("/", (req, res) => {
  upload.array("photos", MAX_PHOTOS)(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        bad(res, "Each photo must be 5 MB or smaller.", "photos");
      } else if (err instanceof multer.MulterError) {
        bad(res, `You can add up to ${MAX_PHOTOS} photos.`, "photos");
      } else {
        bad(res, "Could not read the upload.", "photos");
      }
      return;
    }
    void handleCreate(req, res);
  });
});

export default router;