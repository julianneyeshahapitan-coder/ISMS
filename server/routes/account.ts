import { Router } from "express";
import bcrypt from "bcryptjs";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import { removeImage, saveImage, singlePhoto } from "../imageUpload.js";

const router = Router();
router.use(requireAuth);

interface ProfileRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  school: string | null;
  student_id: string | null;
  avatar_url: string | null;
  role: "student" | "admin";
  created_at: Date;
}

interface HashRow extends RowDataPacket {
  password_hash: string;
}

interface RatingRow extends RowDataPacket {
  rating: number;
  comment: string | null;
  updated_at: Date;
}

interface TicketRow extends RowDataPacket {
  id: number;
  subject: string;
  message: string;
  status: "open" | "answered" | "closed";
  admin_reply: string | null;
  replied_at: Date | null;
  created_at: Date;
}

interface CountRow extends RowDataPacket {
  n: number;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toProfile(r: ProfileRow) {
  return {
    id: r.id,
    fullName: r.full_name,
    email: r.email,
    school: r.school ?? "",
    studentId: r.student_id ?? "",
    avatarUrl: r.avatar_url,
    role: r.role,
    createdAt: r.created_at,
  };
}

async function loadProfile(id: number): Promise<ProfileRow | undefined> {
  const [rows] = await pool.execute<ProfileRow[]>(
    `SELECT id, full_name, email, school, student_id, avatar_url, role, created_at
       FROM users WHERE id = ?`,
    [id]
  );
  return rows[0];
}

/* ---------- Profile ---------- */

router.get("/profile", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const row = await loadProfile(user.id);
    if (!row) {
      res.status(404).json({ message: "Account not found." });
      return;
    }
    res.json(toProfile(row));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your profile." });
  }
});

router.put("/profile", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const fullName = text(body.fullName);
  const school = text(body.school);
  const studentId = text(body.studentId);

  if (fullName.length < 2 || fullName.length > 100) {
    res.status(400).json({ message: "Full name must be 2 to 100 characters.", field: "fullName" });
    return;
  }
  if (school.length > 100 || (user.role === "student" && school.length < 2)) {
    res.status(400).json({ message: "School or campus must be 2 to 100 characters.", field: "school" });
    return;
  }
  if (studentId.length > 30 || (user.role === "student" && studentId.length < 3)) {
    res.status(400).json({ message: "Student ID must be 3 to 30 characters.", field: "studentId" });
    return;
  }

  try {
    await pool.execute<ResultSetHeader>(
      "UPDATE users SET full_name = ?, school = ?, student_id = ? WHERE id = ?",
      [fullName, school || null, studentId || null, user.id]
    );
    const row = await loadProfile(user.id);
    if (!row) {
      res.status(404).json({ message: "Account not found." });
      return;
    }
    res.json(toProfile(row));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update your profile." });
  }
});

router.put(
  "/avatar",
  singlePhoto(async (req, res) => {
    const user = res.locals.user as SessionUser;
    if (!req.file) {
      res.status(400).json({ message: "Choose a photo.", field: "photo" });
      return;
    }
    try {
      const url = await saveImage(req.file.buffer);
      if (!url) {
        res.status(400).json({ message: "Only JPG, PNG, or WebP photos are allowed.", field: "photo" });
        return;
      }
      const [old] = await pool.execute<RowDataPacket[]>("SELECT avatar_url FROM users WHERE id = ?", [user.id]);
      await pool.execute<ResultSetHeader>("UPDATE users SET avatar_url = ? WHERE id = ?", [url, user.id]);
      await removeImage(old[0]?.avatar_url as string | null | undefined);
      res.json({ avatarUrl: url });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Could not save your photo." });
    }
  })
);

router.delete("/avatar", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [old] = await pool.execute<RowDataPacket[]>("SELECT avatar_url FROM users WHERE id = ?", [user.id]);
    await pool.execute<ResultSetHeader>("UPDATE users SET avatar_url = NULL WHERE id = ?", [user.id]);
    await removeImage(old[0]?.avatar_url as string | null | undefined);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not remove your photo." });
  }
});

router.put("/password", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!currentPassword) {
    res.status(400).json({ message: "Enter your current password.", field: "currentPassword" });
    return;
  }
  if (newPassword.length < 8) {
    res.status(400).json({ message: "New password must be at least 8 characters.", field: "newPassword" });
    return;
  }
  if (newPassword.length > 72) {
    res.status(400).json({ message: "New password must be 72 characters or fewer.", field: "newPassword" });
    return;
  }
  if (newPassword === currentPassword) {
    res.status(400).json({ message: "Choose a password different from the current one.", field: "newPassword" });
    return;
  }

  try {
    const [rows] = await pool.execute<HashRow[]>(
      "SELECT password_hash FROM users WHERE id = ?",
      [user.id]
    );
    const ok = rows[0] ? await bcrypt.compare(currentPassword, rows[0].password_hash) : false;
    if (!ok) {
      res.status(400).json({ message: "Current password is incorrect.", field: "currentPassword" });
      return;
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.execute<ResultSetHeader>(
      "UPDATE users SET password_hash = ? WHERE id = ?",
      [hash, user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not change your password." });
  }
});

/* ---------- Platform rating ---------- */

router.get("/rating", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [rows] = await pool.execute<RatingRow[]>(
      "SELECT rating, comment, updated_at FROM platform_ratings WHERE user_id = ?",
      [user.id]
    );
    const row = rows[0];
    res.json({
      rating: row
        ? { rating: row.rating, comment: row.comment ?? "", updatedAt: row.updated_at }
        : null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load your rating." });
  }
});

router.put("/rating", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rating = Number(body.rating);
  const comment = text(body.comment);

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ message: "Choose a rating from 1 to 5 stars." });
    return;
  }
  if (comment.length > 500) {
    res.status(400).json({ message: "Comment must be 500 characters or fewer." });
    return;
  }

  try {
    await pool.execute<ResultSetHeader>(
      `INSERT INTO platform_ratings (user_id, rating, comment)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE rating = ?, comment = ?`,
      [user.id, rating, comment || null, rating, comment || null]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not save your rating." });
  }
});

/* ---------- Customer service tickets ---------- */

router.get("/tickets", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [rows] = await pool.execute<TicketRow[]>(
      `SELECT id, subject, message, status, admin_reply, replied_at, created_at
         FROM support_tickets
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 50`,
      [user.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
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
    res.status(500).json({ message: "Could not load your tickets." });
  }
});

router.post("/tickets", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const subject = text(body.subject);
  const message = text(body.message);

  if (subject.length < 3 || subject.length > 150) {
    res.status(400).json({ message: "Subject must be 3 to 150 characters.", field: "subject" });
    return;
  }
  if (message.length < 10 || message.length > 2000) {
    res.status(400).json({ message: "Message must be 10 to 2000 characters.", field: "message" });
    return;
  }

  try {
    const [counts] = await pool.execute<CountRow[]>(
      "SELECT COUNT(*) AS n FROM support_tickets WHERE user_id = ? AND status = 'open'",
      [user.id]
    );
    if (Number(counts[0]?.n ?? 0) >= 5) {
      res.status(429).json({
        message: "You already have 5 open tickets. Please wait for a reply before sending more.",
      });
      return;
    }
    await pool.execute<ResultSetHeader>(
      "INSERT INTO support_tickets (user_id, subject, message) VALUES (?, ?, ?)",
      [user.id, subject, message]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not send your message." });
  }
});

export default router;