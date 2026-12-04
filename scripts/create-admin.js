// Membuat atau memperbarui akun admin.
// Pemakaian: npm run admin:create -- email@contoh.com password-minimal-8-karakter
import bcrypt from 'bcryptjs';
import { query, pool } from '../src/db.js';

const [email, password] = process.argv.slice(2);

if (!email || !password || password.length < 8) {
  console.error('Pemakaian: node scripts/create-admin.js <email> <password (minimal 8 karakter)>');
  process.exit(1);
}

const hash = await bcrypt.hash(password, 12);

await query(
  `INSERT INTO admins (email, password_hash) VALUES ($1, $2)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
  [email.trim().toLowerCase(), hash],
);

console.log(`Admin ${email} siap digunakan.`);
await pool.end();
