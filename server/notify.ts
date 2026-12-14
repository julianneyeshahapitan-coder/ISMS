import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

export type NotificationCategory =
  | "order"
  | "review"
  | "watchlist"
  | "announcement"
  | "message"
  | "support"
  | "voucher"
  | "store";

// Saves a notification for one user. A failure here is logged but never breaks the action that caused it.
export async function notify(
  db: Db,
  userId: number,
  category: NotificationCategory,
  title: string,
  body: string | null,
  link: string | null
): Promise<void> {
  try {
    await db.execute(
      "INSERT INTO notifications (user_id, category, title, body, link) VALUES (?, ?, ?, ?, ?)",
      [userId, category, title.slice(0, 120), body ? body.slice(0, 255) : null, link ? link.slice(0, 255) : null]
    );
  } catch (err) {
    console.error("Could not save a notification:", err instanceof Error ? err.message : err);
  }
}

interface NameRow extends RowDataPacket {
  full_name: string;
  store_name: string | null;
  store_status: string | null;
}

// "Julianne H." for people, or the store name for an open store.
export function publicName(fullName: string, storeName?: string | null, storeStatus?: string | null): string {
  if (storeName && storeStatus === "active") return storeName;
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0] ?? "Student";
  if (parts.length < 2) return first;
  return `${first} ${(parts[parts.length - 1] ?? "").charAt(0).toUpperCase()}.`;
}

export async function nameOf(db: Db, userId: number): Promise<string> {
  const [rows] = await db.execute<NameRow[]>(
    `SELECT u.full_name, s.name AS store_name, s.status AS store_status
       FROM users u LEFT JOIN stores s ON s.user_id = u.id
      WHERE u.id = ?`,
    [userId]
  );
  const r = rows[0];
  return r ? publicName(r.full_name, r.store_name, r.store_status) : "A student";
}
