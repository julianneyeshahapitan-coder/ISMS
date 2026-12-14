import bcrypt from "bcryptjs";
import type { ResultSetHeader } from "mysql2/promise";
import { pool } from "./db.js";

const [email, password] = process.argv.slice(2);

if (!email || !password) {
  console.log("Usage: npm run reset-password -- email 'NewPassword'");
  process.exit(1);
}
if (password.length < 8 || password.length > 72) {
  console.log("Password must be 8 to 72 characters.");
  process.exit(1);
}

try {
  const hash = await bcrypt.hash(password, 12);
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE users SET password_hash = ? WHERE email = ?",
    [hash, email.toLowerCase()]
  );
  console.log(
    result.affectedRows === 0
      ? "No account with that email."
      : `Password updated for ${email.toLowerCase()}`
  );
} finally {
  await pool.end();
}