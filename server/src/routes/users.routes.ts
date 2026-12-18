import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { AVATAR_COLORS, userSchema, visiblePeople, type User as UserDTO } from '@vfi/shared';
import { z } from 'zod';
import { User } from '../db/models';
import { badRequest, conflict, notFound, parse, toDTO } from '../lib/http';
import { tempPassword } from '../lib/password';
import { sendCredentialsMail } from '../services/mail.service';
import { me, requirePermission } from '../middleware/auth';
import { emitDirectoryChanged, emitSessionRevoked } from '../realtime/socket';

export const usersRouter = Router();

const DIRECTORY_FIELDS = ['id', 'empCode', 'name', 'role', 'designation', 'status', 'avatarColor'] as const;

/** Everyone sees the directory (names and roles); contact details are for Admins and the person themselves. */
usersRouter.get('/', async (req, res) => {
  const all = toDTO<UserDTO[]>(await User.find().sort({ name: 1 }).lean());
  const visible = new Set(visiblePeople(me(req), all).map((u) => u.id));
  const users = all.map((u) =>
    visible.has(u.id) ? u : (Object.fromEntries(DIRECTORY_FIELDS.map((k) => [k, (u as any)[k]])) as UserDTO),
  );
  res.json({ users });
});

async function assertUnique(email: string, empCode: string, exceptId?: string) {
  const notMe = exceptId ? { _id: { $ne: exceptId } } : {};
  if (await User.exists({ ...notMe, email })) throw conflict('Email already in use');
  if (await User.findOne({ ...notMe, empCode }).collation({ locale: 'en', strength: 2 }).lean()) throw conflict('Employee ID already exists');
}

const createSchema = userSchema.and(z.object({ password: z.string().min(8).optional() }));

usersRouter.post('/', requirePermission('manage_users', 'Only an Admin can manage users'), async (req, res) => {
  const body = parse(createSchema, req.body);
  await assertUnique(body.email, body.empCode);
  const password = body.password || tempPassword();
  const count = await User.countDocuments();
  const user = await User.create({
    ...body,
    passwordHash: await bcrypt.hash(password, 12),
    avatarColor: AVATAR_COLORS[count % AVATAR_COLORS.length],
  });
  emitDirectoryChanged();
  const emailed = sendCredentialsMail(user, password, 'welcome');
  res.status(201).json({ user: toDTO(user.toObject()), tempPassword: password, emailed });
});

usersRouter.patch('/:id', requirePermission('manage_users', 'Only an Admin can manage users'), async (req, res) => {
  const id = String(req.params.id);
  const existing = await User.findById(id).lean();
  if (!existing) throw notFound('User not found');
  const body = parse(userSchema, { ...toDTO<Record<string, unknown>>(existing), ...req.body });
  if (id === me(req).id && body.role !== 'super_admin') throw badRequest('You cannot remove your own Admin role');
  await assertUnique(body.email, body.empCode, id);
  const updated = await User.findByIdAndUpdate(
    id,
    { $set: body },
    { returnDocument: 'after', lean: true },
  );
  emitDirectoryChanged();
  res.json({ user: toDTO(updated) });
});

usersRouter.patch('/:id/status', requirePermission('manage_users', 'Only an Admin can change account status'), async (req, res) => {
  const id = String(req.params.id);
  const { status } = parse(z.object({ status: z.enum(['active', 'inactive']) }), req.body);
  if (id === me(req).id) throw badRequest('You cannot deactivate your own account');
  const update: Record<string, unknown> = { $set: { status } };
  if (status === 'inactive') update.$inc = { tokenVersion: 1 };
  const u = await User.findByIdAndUpdate(id, update, { returnDocument: 'after', lean: true });
  if (!u) throw notFound('User not found');
  if (status === 'inactive') emitSessionRevoked(id);
  emitDirectoryChanged();
  res.json({ user: toDTO(u) });
});

usersRouter.post('/:id/reset-password', requirePermission('manage_users', 'Only an Admin can reset passwords'), async (req, res) => {
  const id = String(req.params.id);
  const password = tempPassword();
  const u = await User.findByIdAndUpdate(
    id,
    { $set: { passwordHash: await bcrypt.hash(password, 12) }, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after', lean: true },
  );
  if (!u) throw notFound('User not found');
  emitSessionRevoked(id);
  const emailed = sendCredentialsMail(u, password, 'reset');
  res.json({ user: toDTO(u), tempPassword: password, emailed });
});
