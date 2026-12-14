import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { UPLOAD_DIR, detectImage } from "./routes/products.js";

// ID photos are private. They live next to the public uploads folder and are only served to admins.
export const ID_DIR = path.resolve(UPLOAD_DIR, "..", "private-uploads");
export const MAX_ID_PHOTO_BYTES = 4 * 1024 * 1024;

// Saves the photo if it really is a JPG, PNG, or WebP. Returns the saved file name, or null.
export async function saveIdPhoto(buf: Buffer): Promise<string | null> {
  const ext = detectImage(buf);
  if (!ext) return null;
  await mkdir(ID_DIR, { recursive: true });
  const name = randomUUID() + "." + ext;
  await writeFile(path.join(ID_DIR, name), buf);
  return name;
}

export async function removeIdPhoto(name: string | null | undefined): Promise<void> {
  if (!name) return;
  await unlink(path.join(ID_DIR, path.basename(name))).catch(() => undefined);
}
