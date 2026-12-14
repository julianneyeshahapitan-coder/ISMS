import { pool } from "./db.js";

const [rows] = await pool.query(
  `SELECT id, full_name, email, role, status, school, student_id, created_at
     FROM users ORDER BY id`
);
const list = rows as unknown[];

if (list.length === 0) {
  console.log("No accounts yet.");
} else {
  console.table(list);
}
await pool.end();