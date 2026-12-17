import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { AVATAR_COLORS, userSchema, visiblePeople, type User as UserDTO } from '@vfi/shared';
import { z } from 'zod';
import { Department, User } from '../db/models';
import { badRequest, conflict, notFound, parse, toDTO } from '../lib/http';
import { tempPassword } from '../lib/password';
import { me, requirePermission } from '../middleware/auth';
import { emitDirectoryChanged, emitSessionRevoked } from '../realtime/socket';

export const usersRouter = Router();

const DIRECTORY_FIELDS = ['id', 'empCode', 'name', 'role', 'departmentId', 'designation', 'managerId', 'managedDeptIds', 'status', 'avatarColor'] as const;

/** Everyone sees the directory (names, roles, departments); contact details only within their scope. */
usersRouter.get('/', async (req, res) => {
  const all = toDTO<UserDTO[]>(await User.find().sort({ name: 1 }).lean());
  const visible = new Set(visiblePeople(me(req), all).map((u) => u.id));
  const users = all.map((u) =>
    visible.has(u.id) ? u : (Object.fromEntries(DIRECTORY_FIELDS.map((k) => [k, (u as any)[k]])) as UserDTO),
  );
  res.json({ users });
});

async function validateRefs(body: { departmentId: string; managedDeptIds: string[]; managerId?: string | null }) {
  const deptIds = Array.from(new Set([body.departmentId, ...body.managedDeptIds]));
  if ((await Department.countDocuments({ _id: { $in: deptIds } })) !== deptIds.length) throw badRequest('Select a valid department');
  if (body.managerId && !(await User.exists({ _id: body.managerId }))) throw badRequest('Select a valid reporting manager');
}

async function assertUnique(email: string, empCode: string, exceptId?: string) {
  const notMe = exceptId ? { _id: { $ne: exceptId } } : {};
  if (await User.exists({ ...notMe, email })) throw conflict('Email already in use');
  if (await User.findOne({ ...notMe, empCode }).collation({ locale: 'en', strength: 2 }).lean()) throw conflict('Employee ID already exists');
}

const createSchema = userSchema.and(z.object({ password: z.string().min(8).optional() }));

usersRouter.post('/', requirePermission('manage_users', 'Only Super Admin can manage users'), async (req, res) => {
  const body = parse(createSchema, req.body);
  await validateRefs(body);
  await assertUnique(body.email, body.empCode);
  const password = body.password || tempPassword();
  const count = await User.countDocuments();
  const user = await User.create({
    ...body,
    managedDeptIds: body.role === 'manager' ? body.managedDeptIds : [],
    managerId: body.managerId || null,
    passwordHash: await bcrypt.hash(password, 12),
    mustChangePassword: true,
    avatarColor: AVATAR_COLORS[count % AVATAR_COLORS.length],
  });
  emitDirectoryChanged();
  res.status(201).json({ user: toDTO(user.toObject()), tempPassword: password });
});

usersRouter.patch('/:id', requirePermission('manage_users', 'Only Super Admin can manage users'), async (req, res) => {
  const id = String(req.params.id);
  const existing = await User.findById(id).lean();
  if (!existing) throw notFound('User not found');
  const body = parse(userSchema, { ...toDTO<Record<string, unknown>>(existing), ...req.body });
  if (id === me(req).id && body.role !== 'super_admin') throw badRequest('You cannot remove your own Super Admin role');
  await validateRefs(body);
  await assertUnique(body.email, body.empCode, id);
  const updated = await User.findByIdAndUpdate(
    id,
    { $set: { ...body, managedDeptIds: body.role === 'manager' ? body.managedDeptIds : [], managerId: body.managerId || null } },
    { returnDocument: 'after', lean: true },
  );
  emitDirectoryChanged();
  res.json({ user: toDTO(updated) });
});

usersRouter.patch('/:id/status', requirePermission('manage_users', 'Only Super Admin can change account status'), async (req, res) => {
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

usersRouter.post('/:id/reset-password', requirePermission('manage_users', 'Only Super Admin can reset passwords'), async (req, res) => {
  const id = String(req.params.id);
  const password = tempPassword();
  const u = await User.findByIdAndUpdate(
    id,
    { $set: { passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true }, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after', lean: true },
  );
  if (!u) throw notFound('User not found');
  emitSessionRevoked(id);
  res.json({ user: toDTO(u), tempPassword: password });
});
