import { Router } from 'express';
import { departmentSchema, draftSchema } from '@vfi/shared';
import { Department, Draft, Notification, User } from '../db/models';
import { badRequest, conflict, notFound, parse, toDTO } from '../lib/http';
import { me, requirePermission } from '../middleware/auth';
import { emitDirectoryChanged } from '../realtime/socket';
import { getSettings, updateSettings } from '../services/settings.service';

// ---------------- Departments
export const departmentsRouter = Router();

departmentsRouter.get('/', async (_req, res) => {
  res.json({ departments: toDTO(await Department.find().sort({ name: 1 }).lean()) });
});

async function checkDept(body: { name: string; headId?: string | null }, exceptId?: string) {
  const clash = await Department.findOne({ name: body.name, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .collation({ locale: 'en', strength: 2 })
    .lean();
  if (clash) throw conflict('A department with this name already exists');
  if (body.headId && !(await User.exists({ _id: body.headId }))) throw badRequest('Select a valid department head');
}

departmentsRouter.post('/', requirePermission('manage_departments', 'Only Super Admin can manage departments'), async (req, res) => {
  const body = parse(departmentSchema, req.body);
  await checkDept(body);
  const d = await Department.create({ ...body, headId: body.headId || null });
  emitDirectoryChanged();
  res.status(201).json({ department: toDTO(d.toObject()) });
});

departmentsRouter.patch('/:id', requirePermission('manage_departments', 'Only Super Admin can manage departments'), async (req, res) => {
  const id = String(req.params.id);
  const body = parse(departmentSchema, req.body);
  await checkDept(body, id);
  const d = await Department.findByIdAndUpdate(id, { $set: { ...body, headId: body.headId || null } }, { returnDocument: 'after', lean: true });
  if (!d) throw notFound('Department not found');
  emitDirectoryChanged();
  res.json({ department: toDTO(d) });
});

// ---------------- Settings
export const settingsRouter = Router();

settingsRouter.get('/', async (_req, res) => {
  res.json({ settings: await getSettings() });
});

settingsRouter.patch('/', requirePermission('configure_settings', 'Only Super Admin can change system settings'), async (req, res) => {
  const settings = await updateSettings(req.body);
  emitDirectoryChanged();
  res.json({ settings });
});

// ---------------- Notifications
export const notificationsRouter = Router();

notificationsRouter.get('/', async (req, res) => {
  const items = await Notification.find({ userId: me(req).id }).sort({ createdAt: -1 }).limit(300).lean();
  res.json({ notifications: toDTO(items) });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await Notification.updateMany({ userId: me(req).id, read: false }, { $set: { read: true } });
  res.json({ ok: true });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  await Notification.updateOne({ _id: String(req.params.id), userId: me(req).id }, { $set: { read: true } });
  res.json({ ok: true });
});

// ---------------- Drafts (Create Task)
export const draftsRouter = Router();

draftsRouter.get('/', async (req, res) => {
  res.json({ drafts: toDTO(await Draft.find({ ownerId: me(req).id }).sort({ savedAt: -1 }).lean()) });
});

draftsRouter.post('/', requirePermission('create_task', 'You do not have permission to create tasks'), async (req, res) => {
  const { form } = parse(draftSchema, req.body);
  const id = typeof req.body?.id === 'string' ? req.body.id : undefined;
  const savedAt = new Date();
  const doc = id
    ? await Draft.findOneAndUpdate({ _id: id, ownerId: me(req).id }, { $set: { form, savedAt } }, { returnDocument: 'after', lean: true })
    : null;
  const out = doc ?? (await Draft.create({ ownerId: me(req).id, form, savedAt })).toObject();
  res.json({ draft: toDTO(out) });
});

draftsRouter.delete('/:id', async (req, res) => {
  await Draft.deleteOne({ _id: String(req.params.id), ownerId: me(req).id });
  res.json({ ok: true });
});
