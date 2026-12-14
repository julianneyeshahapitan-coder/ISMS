import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";

const router = Router();
router.use(requireAuth);

interface VoucherRow extends RowDataPacket {
  id: number;
  code: string;
  title: string;
  discount_type: "percent" | "fixed" | "free_shipping";
  discount_value: string | number;
  min_spend: string | number;
  expires_on: string | null;
  unavailable: number;
  used_at: Date | null;
}

interface IdRow extends RowDataPacket {
  id: number;
}

router.get("/", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [rows] = await pool.execute<VoucherRow[]>(
      `SELECT v.id, v.code, v.title, v.discount_type, v.discount_value, v.min_spend,
              DATE_FORMAT(v.expires_at, '%Y-%m-%d') AS expires_on,
              (v.is_active = 0 OR (v.expires_at IS NOT NULL AND v.expires_at < CURDATE())) AS unavailable,
              uv.used_at
         FROM user_vouchers uv
         JOIN vouchers v ON v.id = uv.voucher_id
        WHERE uv.user_id = ?
        ORDER BY uv.claimed_at DESC`,
      [user.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        code: r.code,
        title: r.title,
        discountType: r.discount_type,
        discountValue: Number(r.discount_value),
        minSpend: Number(r.min_spend),
        expiresAt: r.expires_on,
        status: r.used_at ? "used" : Number(r.unavailable) ? "expired" : "available",
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your vouchers." });
  }
});

router.post("/claim", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";

  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) {
    res.status(400).json({ message: "Enter a valid voucher code.", field: "code" });
    return;
  }

  try {
    const [found] = await pool.execute<IdRow[]>(
      `SELECT id FROM vouchers
        WHERE code = ? AND is_active = 1
          AND (expires_at IS NULL OR expires_at >= CURDATE())`,
      [code]
    );
    if (!found[0]) {
      res.status(404).json({ message: "Voucher code not found or expired.", field: "code" });
      return;
    }
    const [result] = await pool.execute<ResultSetHeader>(
      "INSERT IGNORE INTO user_vouchers (user_id, voucher_id) VALUES (?, ?)",
      [user.id, found[0].id]
    );
    if (result.affectedRows === 0) {
      res.status(409).json({ message: "You already claimed this voucher.", field: "code" });
      return;
    }
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not claim the voucher." });
  }
});

export default router;