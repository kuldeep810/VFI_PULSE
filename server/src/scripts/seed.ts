// Production seed: settings, departments and the first Super Admin. Safe to run more than once.
//   npm run seed            (development, from repo root)
//   node server/dist/seed.js (production, after build)
import bcrypt from 'bcryptjs';
import { DEFAULT_DEPARTMENTS } from '@vfi/shared';
import { env } from '../config/env';
import { connectDb, disconnectDb } from '../db/connect';
import { Department, User } from '../db/models';
import { getSettings } from '../services/settings.service';
import { tempPassword } from '../lib/password';

async function seed() {
  await connectDb(env.MONGODB_URI);
  await getSettings(); // creates default settings document if missing

  let created = 0;
  for (const d of DEFAULT_DEPARTMENTS) {
    const exists = await Department.findOne({ name: d.name }).collation({ locale: 'en', strength: 2 }).lean();
    if (!exists) {
      await Department.create(d);
      created++;
    }
  }
  console.log(`✔ Departments ready (${created} created, ${DEFAULT_DEPARTMENTS.length - created} already present)`);

  const adminCount = await User.countDocuments({ role: 'super_admin' });
  if (adminCount > 0) {
    console.log('✔ A Super Admin already exists — no account created');
  } else {
    const name = process.env.SEED_ADMIN_NAME || 'System Administrator';
    const email = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!email) throw new Error('Set SEED_ADMIN_EMAIL (and optionally SEED_ADMIN_NAME / SEED_ADMIN_PASSWORD) in .env');
    const password = process.env.SEED_ADMIN_PASSWORD || tempPassword();
    const adm = await Department.findOne({ code: 'ADM' }).lean();
    const dept = adm ?? (await Department.findOne().lean());
    await User.create({
      empCode: 'VFI-A-0001',
      name,
      email,
      role: 'super_admin',
      departmentId: dept!._id,
      designation: 'Super Admin',
      passwordHash: await bcrypt.hash(password, 12),
      mustChangePassword: true,
      avatarColor: '#2F56A6',
    });
    console.log('\n✔ Super Admin created');
    console.log(`    Email:              ${email}`);
    if (!process.env.SEED_ADMIN_PASSWORD) console.log(`    Temporary password: ${password}`);
    console.log('    You will be asked to set a new password at first sign-in.\n');
  }
  await disconnectDb();
}

seed().catch(async (err) => {
  console.error('✖ Seed failed:', err.message);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
