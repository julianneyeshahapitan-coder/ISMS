import "dotenv/config";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "./db.js";

export type Role = "student" | "admin";

export interface SessionUser {
  id: number;
  fullName: string;
  email: string;
  role: Role;
}

interface SessionRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  role: Role;
  status: string;
  pw_changed: string | number | null;
}

const COOKIE_NAME = "isms_token";

function readSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is missing. Check your .env file.");
  return secret;
}
const SECRET = readSecret();

export function setAuthCookie(
  res: Response,
  userId: number,
  role: Role,
  remember: boolean
): void {
  const days = remember ? 30 : 1;
  const token = jwt.sign({ role }, SECRET, {
    subject: String(userId),
    expiresIn: days * 24 * 60 * 60,
  });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    // "Remember me" off = cookie disappears when the browser closes
    maxAge: remember ? days * 24 * 60 * 60 * 1000 : undefined,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME);
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (!token) {
    res.status(401).json({ message: "Please log in." });
    return;
  }

  let userId: number;
  let issuedAt = 0;
  try {
    const payload = jwt.verify(token, SECRET);
    userId = Number(typeof payload === "object" ? payload.sub : NaN);
    issuedAt = typeof payload === "object" && typeof payload.iat === "number" ? payload.iat : 0;
  } catch {
    clearAuthCookie(res);
    res.status(401).json({ message: "Session expired. Please log in again." });
    return;
  }

  try {
    // Check the database every time so suspended or banned users are cut off immediately.
    const [rows] = await pool.execute<SessionRow[]>(
      "SELECT id, full_name, email, role, status, UNIX_TIMESTAMP(password_changed_at) AS pw_changed FROM users WHERE id = ?",
      [userId]
    );
    const row = rows[0];
    // A password reset signs out every login that was created before it.
    const changedAt = row?.pw_changed ? Number(row.pw_changed) : 0;
    if (!row || row.status !== "active" || issuedAt < changedAt) {
      clearAuthCookie(res);
      res.status(401).json({ message: "This account can no longer log in." });
      return;
    }
    const user: SessionUser = {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
    };
    res.locals.user = user;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error. Please try again." });
  }
}

export function requireAdmin(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  const user = res.locals.user as SessionUser | undefined;
  if (user?.role !== "admin") {
    res.status(403).json({ message: "Administrators only." });
    return;
  }
  next();
}