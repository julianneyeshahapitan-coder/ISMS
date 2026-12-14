import "dotenv/config";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { sendMail } from "../mailer.js";
import { passwordChangedEmail, resetCodeEmail } from "../emails.js";

const router = Router();

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;
const COOLDOWN_SECONDS = 60;
const INVALID = "That code is incorrect or has expired. Please check it or request a new one.";

function readPepper(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is missing. Check your .env file.");
  return secret;
}
const PEPPER = readPepper();

interface UserRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  status: string;
}

interface RecentRow extends RowDataPacket {
  per_hour: number;
  since_last: number | string | null;
}

interface ResetRow extends RowDataPacket {
  id: number;
  code_hash: string;
  attempts: number;
}

/* ---------- Small helpers ---------- */

// The code is stored as a keyed hash, so a copy of the database does not reveal it.
function hashCode(userId: number, code: string): string {
  return createHmac("sha256", PEPPER).update(`${userId}:${code}`).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

// Simple per-IP limit, kept in memory.
const hits = new Map<string, number[]>();
function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  return true;
}

/* ---------- Step 1: ask for a code ---------- */

router.post("/forgot-password", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    res.status(400).json({ message: "Enter a valid email address.", field: "email" });
    return;
  }
  if (!allow(`forgot:${req.ip ?? "unknown"}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ message: "Too many requests. Please wait a few minutes and try again." });
    return;
  }

  try {
    const [users] = await pool.execute<UserRow[]>(
      "SELECT id, full_name, email, status FROM users WHERE email = ?",
      [email]
    );
    const user = users[0];

    // Same answer whether or not the account exists, so nobody can find out who is registered.
    if (!user || user.status !== "active") {
      res.json({ ok: true });
      return;
    }

    const [recent] = await pool.execute<RecentRow[]>(
      `SELECT COUNT(*) AS per_hour,
              MIN(TIMESTAMPDIFF(SECOND, created_at, NOW())) AS since_last
         FROM password_resets
        WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)`,
      [user.id]
    );
    const perHour = Number(recent[0]?.per_hour ?? 0);
    const sinceLast = recent[0]?.since_last == null ? null : Number(recent[0].since_last);
    if (perHour >= MAX_CODES_PER_HOUR || (sinceLast !== null && sinceLast < COOLDOWN_SECONDS)) {
      res.json({ ok: true });
      return;
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

    // Only the newest code works.
    await pool.execute("UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL", [
      user.id,
    ]);
    await pool.execute(
      `INSERT INTO password_resets (user_id, code_hash, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ${CODE_MINUTES} MINUTE))`,
      [user.id, hashCode(user.id, code)]
    );

    try {
      await sendMail({ to: user.email, ...resetCodeEmail(user.full_name, code, CODE_MINUTES) });
    } catch (err) {
      console.error("Could not send the reset email:", err instanceof Error ? err.message : err);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
});

/* ---------- Step 2: check the code and set the new password ---------- */

router.post("/reset-password", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    res.status(400).json({ message: "Enter a valid email address.", field: "email" });
    return;
  }
  if (!/^\d{6}$/.test(code)) {
    res.status(400).json({ message: "Enter the 6-digit code from your email.", field: "code" });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 72) {
    res.status(400).json({ message: "Password must be 8 to 72 characters.", field: "newPassword" });
    return;
  }
  if (!allow(`reset:${req.ip ?? "unknown"}`, 20, 15 * 60 * 1000)) {
    res.status(429).json({ message: "Too many attempts. Please wait a few minutes and try again." });
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [users] = await conn.execute<UserRow[]>(
      "SELECT id, full_name, email, status FROM users WHERE email = ?",
      [email]
    );
    const user = users[0];
    if (!user || user.status !== "active") {
      await conn.rollback();
      res.status(400).json({ message: INVALID, field: "code" });
      return;
    }

    // FOR UPDATE locks the row, so two guesses at the same moment cannot both count as the first.
    const [rows] = await conn.execute<ResetRow[]>(
      `SELECT id, code_hash, attempts
         FROM password_resets
        WHERE user_id = ? AND used_at IS NULL AND expires_at > NOW()
        ORDER BY id DESC
        LIMIT 1
          FOR UPDATE`,
      [user.id]
    );
    const reset = rows[0];
    if (!reset || reset.attempts >= MAX_ATTEMPTS) {
      await conn.rollback();
      res.status(400).json({ message: INVALID, field: "code" });
      return;
    }

    if (!sameHash(reset.code_hash, hashCode(user.id, code))) {
      await conn.execute("UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?", [reset.id]);
      await conn.commit();
      res.status(400).json({ message: INVALID, field: "code" });
      return;
    }

    const hash = await bcrypt.hash(newPassword, 12);
    await conn.execute("UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?", [
      hash,
      user.id,
    ]);
    await conn.execute("UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL", [
      user.id,
    ]);
    await conn.commit();

    res.json({ ok: true });

    // Tell the student, in case it was not them.
    void sendMail({ to: user.email, ...passwordChangedEmail(user.full_name) }).catch((err: unknown) => {
      console.error("Could not send the confirmation email:", err instanceof Error ? err.message : err);
    });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    console.error(err);
    res.status(500).json({ message: "Could not reset your password. Please try again." });
  } finally {
    conn.release();
  }
});

export default router;