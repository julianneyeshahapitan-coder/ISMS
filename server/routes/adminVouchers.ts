import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAdmin, requireAuth } from "../auth.js";

const router = Router();
router.use(requireAuth, requireAdmin);

interface AdminVoucherRow extends RowDataPacket {
  id: number;
  code: string;
  title: string;
  discount_type: "percent" | "fixed" | "free_shipping";
  discount_value: string | number;
  min_spend: string | number;
  expires_on: string | null;
  is_active: number;
  claims: number;
}

router.get("/vouchers", async (_req, res) => {
  try {
    const [rows] = await pool.execute<AdminVoucherRow[]>(
      `SELECT v.id, v.code, v.title, v.discount_type, v.discount_value, v.min_spend,
              DATE_FORMAT(v.expires_at, '%Y-%m-%d') AS expires_on, v.is_active,
              (SELECT COUNT(*) FROM user_vouchers uv WHERE uv.voucher_id = v.id) AS claims
         FROM vouchers v
        ORDER BY v.created_at DESC
        LIMIT 200`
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
        isActive: Boolean(r.is_active),
        claims: Number(r.claims),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load vouchers." });
  }
});

router.post("/vouchers", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const discountType = body.discountType;
  const discountValue = Number(body.discountValue);
  const minSpend = Number(body.minSpend ?? 0);
  const expiresAt =
    typeof body.expiresAt === "string" && body.expiresAt.trim() ? body.expiresAt.trim() : null;

  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) {
    res.status(400).json({ message: "Code must be 3 to 30 letters, numbers, - or _.", field: "code" });
    return;
  }
  if (title.length < 3 || title.length > 100) {
    res.status(400).json({ message: "Title must be 3 to 100 characters.", field: "title" });
    return;
  }
  if (discountType !== "percent" && discountType !== "fixed" && discountType !== "free_shipping") {
    res.status(400).json({ message: "Choose a discount type.", field: "discountType" });
    return;
  }
  if (discountType !== "free_shipping" && (!Number.isFinite(discountValue) || discountValue <= 0)) {
    res.status(400).json({ message: "Discount must be more than 0.", field: "discountValue" });
    return;
  }
  if (discountType === "percent" && discountValue > 100) {
    res.status(400).json({ message: "A percent discount cannot be more than 100.", field: "discountValue" });
    return;
  }
  if (!Number.isFinite(minSpend) || minSpend < 0) {
    res.status(400).json({ message: "Minimum spend cannot be negative.", field: "minSpend" });
    return;
  }
  if (expiresAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) {
    res.status(400).json({ message: "Use a valid expiry date.", field: "expiresAt" });
    return;
  }

  try {
    await pool.execute<ResultSetHeader>(
      `INSERT INTO vouchers (code, title, discount_type, discount_value, min_spend, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [code, title, discountType, discountType === "free_shipping" ? 0 : discountValue, minSpend, expiresAt]
    );
    try {
      const off =
        discountType === "free_shipping"
          ? "free shipping"
          : discountType === "percent"
            ? `${discountValue}% off`
            : `\u20B1${discountValue} off`;
      await pool.execute(
        `INSERT INTO notifications (user_id, category, title, body, link)
         SELECT id, 'voucher', ?, ?, '/account?view=vouchers'
           FROM users WHERE role = 'student' AND status = 'active'`,
        [`New voucher: ${title}`.slice(0, 120), `Use code ${code} for ${off}.`.slice(0, 255)]
      );
    } catch (err) {
      console.error("Could not send the voucher notifications:", err instanceof Error ? err.message : err);
    }
    res.status(201).json({ ok: true });
  } catch (err) {
    if ((err as { code?: string }).code === "ER_DUP_ENTRY") {
      res.status(409).json({ message: "That code already exists.", field: "code" });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Could not create the voucher." });
  }
});

router.post("/vouchers/:id/toggle", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid voucher." });
    return;
  }
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE vouchers SET is_active = 1 - is_active WHERE id = ?",
      [id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Voucher not found." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update the voucher." });
  }
});

export default router;