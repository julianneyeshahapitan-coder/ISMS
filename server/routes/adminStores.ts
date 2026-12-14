import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAdmin, requireAuth } from "../auth.js";
import { notify } from "../notify.js";
import type { SessionUser } from "../auth.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const STATUSES = ["pending", "active", "rejected", "suspended"];

interface AdminStoreRow extends RowDataPacket {
  id: number;
  name: string;
  description: string;
  meetup_location: string | null;
  offers_delivery: number;
  status: "pending" | "active" | "rejected" | "suspended";
  rejection_reason: string | null;
  created_at: Date;
  full_name: string;
  email: string;
  school: string | null;
}

router.get("/stores", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : "pending";
  const filtered = STATUSES.includes(status);
  try {
    const [rows] = await pool.execute<AdminStoreRow[]>(
      `SELECT s.id, s.name, s.description, s.meetup_location, s.offers_delivery,
              s.status, s.rejection_reason, s.created_at,
              u.full_name, u.email, u.school
         FROM stores s
         JOIN users u ON u.id = s.user_id
         ${filtered ? "WHERE s.status = ?" : ""}
        ORDER BY s.created_at ASC
        LIMIT 200`,
      filtered ? [status] : []
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        meetupLocation: r.meetup_location ?? "",
        offersDelivery: Boolean(r.offers_delivery),
        status: r.status,
        rejectionReason: r.rejection_reason,
        createdAt: r.created_at,
        ownerName: r.full_name,
        ownerEmail: r.email,
        ownerSchool: r.school ?? "",
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load stores." });
  }
});

router.post("/stores/:id/decision", async (req, res) => {
  const id = Number(req.params.id);
  const admin = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "";
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 255) : "";

  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid store." });
    return;
  }

  let sql: string;
  let params: (string | number | null)[];
  if (action === "approve") {
    sql = `UPDATE stores
              SET status = 'active', rejection_reason = NULL,
                  approved_at = NOW(), approved_by = ?
            WHERE id = ? AND status = 'pending'`;
    params = [admin.id, id];
  } else if (action === "reject") {
    sql = "UPDATE stores SET status = 'rejected', rejection_reason = ? WHERE id = ? AND status = 'pending'";
    params = [reason || null, id];
  } else if (action === "suspend") {
    sql = "UPDATE stores SET status = 'suspended' WHERE id = ? AND status = 'active'";
    params = [id];
  } else if (action === "restore") {
    sql = "UPDATE stores SET status = 'active' WHERE id = ? AND status = 'suspended'";
    params = [id];
  } else {
    res.status(400).json({ message: "Unknown action." });
    return;
  }

  try {
    const [result] = await pool.execute<ResultSetHeader>(sql, params);
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Store not found, or it is no longer in that state." });
      return;
    }
    const [owner] = await pool.execute<(RowDataPacket & { user_id: number; name: string })[]>(
      "SELECT user_id, name FROM stores WHERE id = ?",
      [id]
    );
    if (owner[0]) {
      const name = owner[0].name;
      const messages: Record<string, [string, string]> = {
        approve: ["Your store is open", `${name} was approved. You can add products now.`],
        reject: ["Store application rejected", `${name} was rejected${reason ? `: ${reason}` : "."} Update your details and resubmit.`],
        suspend: ["Your store was suspended", `${name} is suspended. Message an admin if you think this is a mistake.`],
        restore: ["Your store is back", `${name} was restored and is visible again.`],
      };
      const m = messages[action];
      if (m) await notify(pool, owner[0].user_id, "store", m[0], m[1], "/account?view=store");
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update the store." });
  }
});

export default router;