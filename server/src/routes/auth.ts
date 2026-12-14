import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../db.js'; 
import { sendResetEmail } from '../lib/email.js';

const router = Router();

// 1. Request Reset Code
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;

  try {
    const [users]: any = await pool.execute('SELECT id FROM users WHERE email = ?', [email.toLowerCase()]);
    
    if (users.length === 0) {
      return res.status(200).json({ ok: true, message: "If that email exists, a code has been sent." });
    }

    const user = users[0];
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); 

    await pool.execute('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL', [user.id]);
    await pool.execute(
      'INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES (?, ?, ?)',
      [user.id, codeHash, expiresAt]
    );

    await sendResetEmail(email, code);
    res.status(200).json({ ok: true, message: "If that email exists, a code has been sent." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, message: "Server error" });
  }
});

// 2. Verify Code and Reset Password
router.post('/reset-password', async (req, res) => {
  const { email, code, newPassword } = req.body;

  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ ok: false, message: "Password must be 8+ characters." });
  }

  try {
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');

    const [resets]: any = await pool.execute(
      `SELECT pr.id, pr.user_id 
       FROM password_resets pr
       JOIN users u ON u.id = pr.user_id
       WHERE u.email = ? AND pr.code_hash = ? AND pr.expires_at > NOW() AND pr.used_at IS NULL`,
      [email.toLowerCase(), codeHash]
    );

    if (resets.length === 0) {
      return res.status(400).json({ ok: false, message: "Invalid or expired code." });
    }

    const reset = resets[0];
    const hash = await bcrypt.hash(newPassword, 12);

    await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, reset.user_id]);
    await pool.execute('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [reset.id]);

    res.status(200).json({ ok: true, message: "Password updated successfully." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, message: "Server error" });
  }
});

export default router;
