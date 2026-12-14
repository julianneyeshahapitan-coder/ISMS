import { Router } from "express";
import type { Response } from "express";
import multer from "multer";
import bcrypt from "bcryptjs";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import {
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
} from "../auth.js";
import type { Role, SessionUser } from "../auth.js";
import { MAX_ID_PHOTO_BYTES, removeIdPhoto, saveIdPhoto } from "../idPhotos.js";
import { captchaAllowed, checkCaptcha, newCaptcha } from "../captcha.js";

const idUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ID_PHOTO_BYTES, files: 1, fields: 12 },
});

const router = Router();
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

interface UserRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  role: Role;
  status: "pending" | "active" | "rejected" | "suspended" | "banned";
  rejection_reason: string | null;
  id_photo: string | null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function fail(res: Response, status: number, message: string, field?: string) {
  res.status(status).json({ message, field });
}

function isDuplicate(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "ER_DUP_ENTRY";
}

router.get("/captcha", (req, res) => {
  if (!captchaAllowed(req.ip ?? "unknown")) {
    res.status(429).json({ message: "Too many requests. Please wait a few minutes." });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.json(newCaptcha());
});

router.post(
  "/register",
  (req, res, next) => {
    idUpload.single("idPhoto")(req, res, (err: unknown) => {
      if (err) {
        const tooBig = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE";
        fail(res, 400, tooBig ? "The ID photo must be 4 MB or smaller." : "Could not read the ID photo.", "idPhoto");
        return;
      }
      next();
    });
  },
  async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const fullName = text(body.fullName);
  const email = text(body.email).toLowerCase();
  const school = text(body.school);
  const studentId = text(body.studentId);
  const password = typeof body.password === "string" ? body.password : "";

  if (!checkCaptcha(body.captchaToken, body.captchaAnswer)) {
    fail(res, 400, "The security code is wrong or has expired. Try the new code.", "captcha");
    return;
  }

  // The server validates again. Never trust the browser.
  if (!fullName || fullName.length > 100) {
    fail(res, 400, "Enter your full name.", "fullName");
    return;
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    fail(res, 400, "Enter a valid email address.", "email");
    return;
  }
  if (school.length < 2 || school.length > 100) {
    fail(res, 400, "Enter your school or campus.", "school");
    return;
  }
  if (studentId.length < 3 || studentId.length > 30) {
    fail(res, 400, "Enter your student ID number.", "studentId");
    return;
  }
  if (password.length < 8 || password.length > 72) {
    fail(res, 400, "Password must be 8 to 72 characters.", "password");
    return;
  }

  const photoFile = req.file;
  if (!photoFile) {
    fail(res, 400, "Upload a clear photo of your student ID.", "idPhoto");
    return;
  }

  let savedPhoto: string | null = null;
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const [existing] = await pool.execute<UserRow[]>(
      "SELECT id, status, id_photo FROM users WHERE email = ?",
      [email]
    );

    if (existing.length > 0) {
      // A rejected student may correct their details and resubmit (flowchart, Section A).
      if (existing[0].status === "rejected") {
        savedPhoto = await saveIdPhoto(photoFile.buffer);
        if (!savedPhoto) {
          fail(res, 400, "The ID photo must be a JPG, PNG, or WebP image.", "idPhoto");
          return;
        }
        await pool.execute(
          `UPDATE users
              SET full_name = ?, password_hash = ?, school = ?, student_id = ?, id_photo = ?,
                  status = 'pending', rejection_reason = NULL
            WHERE id = ?`,
          [fullName, passwordHash, school, studentId, savedPhoto, existing[0].id]
        );
        await removeIdPhoto(existing[0].id_photo);
        res.json({ status: "pending" });
        return;
      }
      fail(res, 409, "An account with this email already exists.", "email");
      return;
    }

    savedPhoto = await saveIdPhoto(photoFile.buffer);
    if (!savedPhoto) {
      fail(res, 400, "The ID photo must be a JPG, PNG, or WebP image.", "idPhoto");
      return;
    }
    await pool.execute(
      `INSERT INTO users (full_name, email, password_hash, school, student_id, id_photo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [fullName, email, passwordHash, school, studentId, savedPhoto]
    );
    res.status(201).json({ status: "pending" });
  } catch (err) {
    await removeIdPhoto(savedPhoto);
    if (isDuplicate(err)) {
      fail(res, 409, "An account with this email already exists.", "email");
      return;
    }
    console.error(err);
    fail(res, 500, "Server error. Please try again.");
  }
  }
);

router.post("/login", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const email = text(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const remember = body.remember === true;

  if (!email || !password) {
    fail(res, 400, "Enter your email and password.");
    return;
  }

  try {
    const [rows] = await pool.execute<UserRow[]>(
      `SELECT id, full_name, email, password_hash, role, status, rejection_reason
         FROM users WHERE email = ?`,
      [email]
    );
    const user = rows[0];
    const matches = await bcrypt.compare(
      password,
      user ? user.password_hash : DUMMY_HASH
    );
    if (!user || !matches) {
      fail(res, 401, "Incorrect email or password.");
      return;
    }

    if (user.status === "pending") {
      fail(res, 403, "Your registration is still waiting for admin approval. Please check back later.");
      return;
    }
    if (user.status === "rejected") {
      const reason = user.rejection_reason ? `: ${user.rejection_reason}` : ".";
      fail(res, 403, `Your registration was rejected${reason} Please register again with correct details.`);
      return;
    }
    if (user.status === "suspended") {
      fail(res, 403, "This account is suspended. Please contact an administrator.");
      return;
    }
    if (user.status === "banned") {
      fail(res, 403, "This account has been banned.");
      return;
    }

    setAuthCookie(res, user.id, user.role, remember);
    res.json({
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Server error. Please try again.");
  }
});

router.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get("/me", requireAuth, (_req, res) => {
  res.json({ user: res.locals.user as SessionUser });
});

export default router;