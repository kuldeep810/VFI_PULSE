// Production seed: settings and the first Admin. Safe to run more than once.
//   npm run seed            (development, from repo root)
//   node server/dist/seed.js (production, after build)
import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { connectDb, disconnectDb } from '../db/connect';
import { User } from '../db/models';
import { getSettings } from '../services/settings.service';
import { tempPassword } from '../lib/password';

async function seed() {
  await connectDb(env.MONGODB_URI);
  await getSettings(); // creates default settings document if missing

  const adminCount = await User.countDocuments({ role: 'super_admin' });
  if (adminCount > 0) {
    console.log('✔ An Admin already exists — no account created');
  } else {
    const name = process.env.SEED_ADMIN_NAME || 'System Administrator';
    const email = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!email) throw new Error('Set SEED_ADMIN_EMAIL (and optionally SEED_ADMIN_NAME / SEED_ADMIN_PASSWORD) in .env');
    const password = process.env.SEED_ADMIN_PASSWORD || tempPassword();
    await User.create({
      empCode: 'VFI-A-0001',
      name,
      email,
      role: 'super_admin',
      designation: '',
      passwordHash: await bcrypt.hash(password, 12),
      avatarColor: '#2F56A6',
    });
    console.log('\n✔ Admin created');
    console.log(`    Email:              ${email}`);
    if (!process.env.SEED_ADMIN_PASSWORD) console.log(`    Password:           ${password}`);
    console.log('    Set your own password after signing in: Settings → My profile.\n');
  }
  await disconnectDb();
}

seed().catch(async (err) => {
  console.error('✖ Seed failed:', err.message);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
