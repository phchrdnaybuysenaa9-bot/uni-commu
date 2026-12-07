import { normalizeUniversityEmail } from '../auth/university-email.mjs';
import { auditAdmin } from './common.mjs';

// Server-side maintenance only: never exposed through an HTTP endpoint or run at startup.
export async function bootstrapAdmin(db, input) {
  const email = normalizeUniversityEmail(input);
  if (!email) throw new Error('A university email address is required.');
  return db.transaction(async tx => {
    const [accounts] = await tx.execute(`SELECT id,role FROM ${tx.users} ORDER BY id FOR UPDATE`, []);
    const [[user]] = await tx.execute(`SELECT id,email,role,email_verified_at FROM ${tx.users} WHERE email=?`, [email]);
    if (!user) throw new Error('This account must register first.');
    if (!user.email_verified_at) throw new Error('This account must verify its email first.');
    if (user.role === 'admin') return { id: String(user.id), email: user.email, role: 'admin', changed: false };
    if (accounts.some(account => account.role === 'admin')) throw new Error('An administrator already exists; use the existing administrator account.');
    await tx.execute(`UPDATE ${tx.users} SET role='admin' WHERE id=?`, [user.id]);
    await tx.execute(`DELETE FROM ${tx.sessions} WHERE user_id=?`, [user.id]);
    await auditAdmin(tx, user.id, 'admin.bootstrap', 'user', user.id, { role: user.role }, { role: 'admin' });
    return { id: String(user.id), email: user.email, role: 'admin', changed: true };
  });
}
