import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAdmin, requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import path from "node:path";
import { ID_DIR, removeIdPhoto } from "../idPhotos.js";

const router = Router();
router.use(requireAuth, requireAdmin);

// Schools are compared without spaces, dashes, dots or capital letters,
// so "SKSU - Isulan Campus" and "SKSU-Isulan Campus" count as the same school.
function schoolKey(col: string): string {
  return "REPLACE(REPLACE(REPLACE(LOWER(COALESCE(" + col + ", '')), ' ', ''), '-', ''), '.', '')";
}

interface PendingRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  school: string | null;
  student_id: string | null;
  roster_name: string | null;
  roster_other: number;
  id_photo: string | null;
  created_at: Date;
}

interface CountRow extends RowDataPacket {
  status: string;
  n: number;
}

router.get("/registrations", async (_req, res) => {
  try {
    const [rows] = await pool.execute<PendingRow[]>(
      `SELECT id, full_name, email, school, student_id, created_at, id_photo,
            (SELECT r.full_name FROM school_students r
              WHERE r.student_id = users.student_id AND r.school_key = ${schoolKey("users.school")} LIMIT 1) AS roster_name,
            (SELECT COUNT(*) FROM school_students r2
              WHERE r2.student_id = users.student_id AND r2.school_key <> ${schoolKey("users.school")}) AS roster_other
         FROM users
        WHERE role = 'student' AND status = 'pending'
        ORDER BY created_at ASC`
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        school: r.school ?? "",
        studentId: r.student_id ?? "",
        rosterName: r.roster_name,
        rosterOtherSchool: Number(r.roster_other) > 0,
        hasIdPhoto: r.id_photo !== null,
        createdAt: r.created_at,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load registrations." });
  }
});

// Only admins can open a student's ID photo. It is never served from the public uploads folder.
router.get("/users/:id/id-photo", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid user." });
    return;
  }
  try {
    const [rows] = await pool.execute<RowDataPacket[]>("SELECT id_photo FROM users WHERE id = ?", [id]);
    const name = rows[0]?.id_photo as string | null | undefined;
    if (!name) {
      res.status(404).json({ message: "No ID photo on file." });
      return;
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.sendFile(path.join(ID_DIR, path.basename(name)), (err) => {
      if (err && !res.headersSent) res.status(404).json({ message: "The ID photo file is missing." });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load the ID photo." });
  }
});

router.get("/stats", async (_req, res) => {
  try {
    const [rows] = await pool.execute<CountRow[]>(
      `SELECT status, COUNT(*) AS n
         FROM users WHERE role = 'student' GROUP BY status`
    );
    const stats: Record<string, number> = {
      pending: 0,
      active: 0,
      rejected: 0,
      suspended: 0,
    };
    for (const row of rows) {
      if (row.status in stats) stats[row.status] = Number(row.n);
    }
    res.json(stats);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load stats." });
  }
});

router.post("/users/:id/approve", async (req, res) => {
  const id = Number(req.params.id);
  const admin = res.locals.user as SessionUser;
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid user." });
    return;
  }
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE users
          SET status = 'active', rejection_reason = NULL,
              approved_at = NOW(), approved_by = ?
        WHERE id = ? AND role = 'student' AND status = 'pending'`,
      [admin.id, id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "No pending registration found." });
      return;
    }
    // The admin has checked this student, so add them to the roster if they are not on it yet.
    try {
      await pool.execute(
        `INSERT IGNORE INTO school_students (student_id, full_name, school)
         SELECT student_id, full_name, school FROM users
          WHERE id = ? AND student_id IS NOT NULL AND student_id <> ''`,
        [id]
      );
    } catch (err) {
      console.error("Could not add the approved student to the roster:", err instanceof Error ? err.message : err);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not approve the account." });
  }
});

router.post("/users/:id/reject", async (req, res) => {
  const id = Number(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const reason =
    typeof body.reason === "string" ? body.reason.trim().slice(0, 255) : "";
  if (!Number.isInteger(id)) {
    res.status(400).json({ message: "Invalid user." });
    return;
  }
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE users
          SET status = 'rejected', rejection_reason = ?
        WHERE id = ? AND role = 'student' AND status = 'pending'`,
      [reason || null, id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: "No pending registration found." });
      return;
    }
    // A rejected registration does not keep its ID photo. The student uploads a new one when they re-register.
    const [photoRow] = await pool.execute<RowDataPacket[]>("SELECT id_photo FROM users WHERE id = ?", [id]);
    await removeIdPhoto(photoRow[0]?.id_photo as string | null | undefined);
    await pool.execute<ResultSetHeader>("UPDATE users SET id_photo = NULL WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not reject the account." });
  }
});

interface RosterRow extends RowDataPacket {
  id: number;
  student_id: string;
  full_name: string;
  school: string | null;
  course: string | null;
  year_level: string | null;
  account_id: number | null;
  account_name: string | null;
  account_email: string | null;
  account_status: string | null;
}

interface UnlistedRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  school: string | null;
  student_id: string | null;
  status: string;
}

function searchWords(raw: unknown): string[] {
  const q = typeof raw === "string" ? raw : "";
  return q
    .toLowerCase()
    .replace(/[%_]/g, " ")
    .split(" ")
    .filter((w) => w.length >= 1)
    .slice(0, 5);
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

router.get("/roster/summary", async (_req, res) => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM school_students");
    res.json({ total: Number(rows[0]?.n ?? 0) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load the roster." });
  }
});

router.get("/roster/search", async (req, res) => {
  const raw = typeof req.query.q === "string" ? req.query.q : "";
  const words = searchWords(raw);
  if (raw.trim().length < 2 || words.length === 0) {
    res.json({ results: [], unlisted: [] });
    return;
  }
  try {
    const rosterWhere: string[] = [];
    const rosterParams: string[] = [];
    const userWhere: string[] = [];
    const userParams: string[] = [];
    for (const w of words) {
      const like = "%" + w + "%";
      rosterWhere.push("(r.full_name LIKE ? OR r.student_id LIKE ?)");
      rosterParams.push(like, like);
      userWhere.push("(u.full_name LIKE ? OR u.student_id LIKE ? OR u.email LIKE ?)");
      userParams.push(like, like, like);
    }

    const [found] = await pool.execute<RosterRow[]>(
      "SELECT r.id, r.student_id, r.full_name, r.school, r.course, r.year_level, " +
        "u.id AS account_id, u.full_name AS account_name, u.email AS account_email, u.status AS account_status " +
        "FROM school_students r " +
        "LEFT JOIN users u ON u.student_id = r.student_id AND u.role = 'student' " +
        "AND " + schoolKey("u.school") + " = r.school_key " +
        "WHERE " + rosterWhere.join(" AND ") + " ORDER BY r.full_name LIMIT 25",
      rosterParams
    );

    const [unlisted] = await pool.execute<UnlistedRow[]>(
      "SELECT u.id, u.full_name, u.email, u.school, u.student_id, u.status " +
        "FROM users u " +
        "WHERE u.role = 'student' " +
        "AND (u.student_id IS NULL OR NOT EXISTS (SELECT 1 FROM school_students rs " +
        "WHERE rs.student_id = u.student_id AND rs.school_key = " + schoolKey("u.school") + ")) " +
        "AND " + userWhere.join(" AND ") + " ORDER BY u.full_name LIMIT 25",
      userParams
    );

    res.json({
      results: found.map((r) => ({
        id: r.id,
        studentId: r.student_id,
        fullName: r.full_name,
        school: r.school ?? "",
        course: r.course ?? "",
        yearLevel: r.year_level ?? "",
        account:
          r.account_id === null
            ? null
            : {
                id: r.account_id,
                fullName: r.account_name ?? "",
                email: r.account_email ?? "",
                status: r.account_status ?? "",
              },
      })),
      unlisted: unlisted.map((u) => ({
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        school: u.school ?? "",
        studentId: u.student_id ?? "",
        status: u.status,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not search the roster." });
  }
});

router.post("/roster/import", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(body.rows) ? body.rows : null;
  if (!raw || raw.length === 0 || raw.length > 500) {
    res.status(400).json({ message: "Send 1 to 500 rows at a time." });
    return;
  }
  const rows: (string | null)[][] = [];
  let skipped = 0;
  for (const item of raw) {
    const r = (item ?? {}) as Record<string, unknown>;
    const studentId = clip(r.studentId, 30);
    const fullName = clip(r.fullName, 120);
    if (studentId.length < 3 || fullName.length < 2) {
      skipped++;
      continue;
    }
    rows.push([
      studentId,
      fullName,
      clip(r.school, 100) || null,
      clip(r.course, 100) || null,
      clip(r.yearLevel, 20) || null,
    ]);
  }
  if (rows.length === 0) {
    res.status(400).json({ message: "No valid rows. Each row needs a student ID and a full name." });
    return;
  }
  try {
    await pool.query<ResultSetHeader>(
      "INSERT INTO school_students (student_id, full_name, school, course, year_level) VALUES ? " +
        "ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), school = VALUES(school), " +
        "course = VALUES(course), year_level = VALUES(year_level)",
      [rows]
    );
    res.json({ saved: rows.length, skipped });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not import the roster." });
  }
});

export default router;