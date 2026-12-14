import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";

const router = Router();
router.use(requireAuth);

interface NotificationRow extends RowDataPacket {
  id: number;
  category: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: number;
  created_at: Date;
}

interface CountRow extends RowDataPacket {
  n: string | number;
}

// Numbers for the badges on the bottom bar: unread notifications and unread messages.
router.get("/counts", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [n] = await pool.execute<CountRow[]>(
      "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0",
      [user.id]
    );
    const [m] = await pool.execute<CountRow[]>(
      `SELECT COUNT(*) AS n
         FROM chat_messages cm
         JOIN chats c ON c.id = cm.chat_id
        WHERE (c.user_one_id = ? OR c.user_two_id = ?)
          AND cm.sender_id <> ?
          AND cm.id > IF(c.user_one_id = ?, c.one_last_read_id, c.two_last_read_id)`,
      [user.id, user.id, user.id, user.id]
    );
    res.json({ notifications: Number(n[0]?.n ?? 0), messages: Number(m[0]?.n ?? 0) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load the counts." });
  }
});

router.get("/", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [rows] = await pool.execute<NotificationRow[]>(
      `SELECT id, category, title, body, link, is_read, created_at
         FROM notifications WHERE user_id = ?
        ORDER BY id DESC LIMIT 100`,
      [user.id]
    );
    const [unread] = await pool.execute<CountRow[]>(
      "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0",
      [user.id]
    );
    res.json({
      unread: Number(unread[0]?.n ?? 0),
      items: rows.map((r) => ({
        id: r.id,
        category: r.category,
        title: r.title,
        body: r.body,
        link: r.link,
        isRead: Boolean(r.is_read),
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your notifications." });
  }
});

router.put("/read-all", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    await pool.execute<ResultSetHeader>(
      "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
      [user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update your notifications." });
  }
});

router.put("/:id/read", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid notification." });
    return;
  }
  try {
    await pool.execute<ResultSetHeader>(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
      [id, user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update the notification." });
  }
});

router.delete("/:id", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid notification." });
    return;
  }
  try {
    await pool.execute<ResultSetHeader>("DELETE FROM notifications WHERE id = ? AND user_id = ?", [id, user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not delete the notification." });
  }
});

export default router;
