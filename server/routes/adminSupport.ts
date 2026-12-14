import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAdmin, requireAuth } from "../auth.js";
import { notify } from "../notify.js";

const router = Router();
router.use(requireAuth, requireAdmin);

interface TicketRow extends RowDataPacket {
  id: number;
  user_id: number;
  full_name: string;
  email: string;
  subject: string;
  message: string;
  status: "open" | "answered" | "closed";
  admin_reply: string | null;
  replied_at: Date | null;
  created_at: Date;
}

interface SummaryRow extends RowDataPacket {
  n: number;
  avg: string | number | null;
}

interface DistRow extends RowDataPacket {
  rating: number;
  n: number;
}

interface RecentRow extends RowDataPacket {
  rating: number;
  comment: string | null;
  updated_at: Date;
  full_name: string;
}

const STATUSES = ["open", "answered", "closed"];

router.get("/tickets", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : "open";
  const filtered = STATUSES.includes(status);
  const order = status === "open" ? "ASC" : "DESC";
  try {
    const [rows] = await pool.execute<TicketRow[]>(
      `SELECT t.id, t.user_id, u.full_name, u.email, t.subject, t.message,
              t.status, t.admin_reply, t.replied_at, t.created_at
         FROM support_tickets t
         JOIN users u ON u.id = t.user_id
         ${filtered ? "WHERE t.status = ?" : ""}
        ORDER BY t.created_at ${order}
        LIMIT 200`,
      filtered ? [status] : []
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        fullName: r.full_name,
        email: r.email,
        subject: r.subject,
        message: r.message,
        status: r.status,
        adminReply: r.admin_reply,
        repliedAt: r.replied_at,
        createdAt: r.created_at,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load tickets." });
  }
});

router.post("/tickets/:id/reply", async (req, res) => {
  const id = Number(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const reply = typeof body.reply === "string" ? body.reply.trim() : "";
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid ticket." });
    return;
  }
  if (reply.length < 1 || reply.length > 2000) {
    res.status(400).json({ message: "Reply must be 1 to 2000 characters." });
    return;
  }
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE support_tickets
          SET admin_reply = ?, status = 'answered', replied_at = NOW()
        WHERE id = ? AND status <> 'closed'`,
      [reply, id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Ticket not found or already closed." });
      return;
    }
    const [owner] = await pool.execute<(RowDataPacket & { user_id: number; subject: string })[]>(
      "SELECT user_id, subject FROM support_tickets WHERE id = ?",
      [id]
    );
    if (owner[0]) {
      await notify(
        pool,
        owner[0].user_id,
        "support",
        "Customer service replied",
        `Reply to "${owner[0].subject}": ${reply.slice(0, 120)}`,
        "/account?view=support"
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not send the reply." });
  }
});

router.post("/tickets/:id/close", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid ticket." });
    return;
  }
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE support_tickets SET status = 'closed' WHERE id = ? AND status <> 'closed'",
      [id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "Ticket not found or already closed." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not close the ticket." });
  }
});

router.get("/ratings", async (_req, res) => {
  try {
    const [summaryRows] = await pool.execute<SummaryRow[]>(
      "SELECT COUNT(*) AS n, AVG(rating) AS avg FROM platform_ratings"
    );
    const [distRows] = await pool.execute<DistRow[]>(
      "SELECT rating, COUNT(*) AS n FROM platform_ratings GROUP BY rating"
    );
    const [recentRows] = await pool.execute<RecentRow[]>(
      `SELECT r.rating, r.comment, r.updated_at, u.full_name
         FROM platform_ratings r
         JOIN users u ON u.id = r.user_id
        ORDER BY r.updated_at DESC
        LIMIT 50`
    );

    const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    for (const row of distRows) distribution[String(row.rating)] = Number(row.n);

    const summary = summaryRows[0];
    res.json({
      count: Number(summary?.n ?? 0),
      average: summary?.avg == null ? null : Number(summary.avg),
      distribution,
      recent: recentRows.map((r) => ({
        rating: r.rating,
        comment: r.comment ?? "",
        fullName: r.full_name,
        updatedAt: r.updated_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load ratings." });
  }
});

export default router;