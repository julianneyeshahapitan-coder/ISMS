import bcrypt from 'bcryptjs';
import { pool } from './db.js';

async function fixPasswords() {
  const adminHash = await bcrypt.hash('admin123', 10);
  const studentHash = await bcrypt.hash('password123', 10);

  await pool.execute('UPDATE users SET password_hash = ? WHERE email = ?', [adminHash, 'admin@gmail.com']);
  await pool.execute('UPDATE users SET password_hash = ? WHERE role = ?', [studentHash, 'student']);
  
  console.log('? Passwords successfully updated in the database!');
  process.exit(0);
}

fixPasswords();
