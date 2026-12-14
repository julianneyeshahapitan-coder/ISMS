import type { RowDataPacket } from "mysql2/promise";
import { pool } from "./db.js";

interface Found extends RowDataPacket {
  t: string;
  c: string | null;
}

// Tells you clearly when the database is missing something the code needs.
export async function checkSchema(): Promise<string[]> {
  const needs: { table: string; column?: string }[] = [
    { table: "product_variants", column: "photo_url" },
    { table: "product_variants", column: "is_active" },
    { table: "cart_items" },
    { table: "orders", column: "variant_id" },
    { table: "orders", column: "quantity" },
    { table: "orders", column: "fulfillment" },
    { table: "chats" },
    { table: "chat_messages" },
  ];
  const [rows] = await pool.query<Found[]>(
    `SELECT TABLE_NAME AS t, COLUMN_NAME AS c
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()`
  );
  const have = new Set(rows.map((r) => `${r.t}.${r.c}`));
  const tables = new Set(rows.map((r) => r.t));
  const missing: string[] = [];
  for (const n of needs) {
    if (n.column ? !have.has(`${n.table}.${n.column}`) : !tables.has(n.table)) {
      missing.push(n.column ? `${n.table}.${n.column}` : n.table);
    }
  }
  return missing;
}
