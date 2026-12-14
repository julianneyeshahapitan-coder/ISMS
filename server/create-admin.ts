import bcrypt from "bcryptjs";
import { pool } from "./db.js";

const [name, email, password] = process.argv.slice(2);

if (!name || !email || !password) {
  console.log('Usage: npm run create-admin -- "Full Name" email password');
  process.exit(1);
}
if (password.length < 8) {
  console.log("Password must be at least 8 characters.");
  process.exit(1);
}

try {
  const hash = await bcrypt.hash(password, 12);
  await pool.execute(
    `INSERT INTO users (full_name, email, password_hash, role, status, approved_at)
     VALUES (?, ?, ?, 'admin', 'active', NOW())`,
    [name, email.toLowerCase(), hash]
  );
  console.log(`Admin created: ${email.toLowerCase()}`);
} catch (err) {
  if ((err as { code?: string }).code === "ER_DUP_ENTRY") {
    console.log("That email already has an account.");
  } else {
    console.error(err);
  }
} finally {
  await pool.end();
}