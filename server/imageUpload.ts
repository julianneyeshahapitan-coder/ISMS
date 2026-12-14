import multer from "multer";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Request, Response } from "express";
import { UPLOAD_DIR, detectImage } from "./routes/products.js";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 5 },
});

// Reads one uploaded photo (field name "photo") before running the handler.
export function singlePhoto(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    upload.single("photo")(req, res, (err: unknown) => {
      if (err) {
        const tooBig = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE";
        res.status(400).json({
          message: tooBig ? "The photo must be 2 MB or smaller." : "Could not read the upload.",
          field: "photo",
        });
        return;
      }
      void handler(req, res);
    });
  };
}

// Saves the photo if it really is a JPG, PNG, or WebP. Returns its public path, or null.
export async function saveImage(buf: Buffer): Promise<string | null> {
  const ext = detectImage(buf);
  if (!ext) return null;
  const name = randomUUID() + "." + ext;
  await writeFile(path.join(UPLOAD_DIR, name), buf);
  return "/uploads/" + name;
}

export async function removeImage(url: string | null | undefined): Promise<void> {
  if (!url || !url.startsWith("/uploads/")) return;
  await unlink(path.join(UPLOAD_DIR, path.basename(url))).catch(() => undefined);
}
