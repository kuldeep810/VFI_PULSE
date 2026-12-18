import { Router } from 'express';
import { draftSchema } from '@vfi/shared';
import { Draft, Notification } from '../db/models';
import { parse, toDTO } from '../lib/http';
import { me, requirePermission } from '../middleware/auth';
import { emitDirectoryChanged } from '../realtime/socket';
import { mailEnabled } from '../services/mail.service';
import { getSettings, updateSettings } from '../services/settings.service';

// ---------------- Settings
export const settingsRouter = Router();

settingsRouter.get('/', async (_req, res) => {
  res.json({ settings: { ...(await getSettings()), emailEnabled: mailEnabled() } });
});

settingsRouter.patch('/', requirePermission('configure_settings', 'Only an Admin can change system settings'), async (req, res) => {
  const settings = await updateSettings(req.body);
  emitDirectoryChanged();
  res.json({ settings: { ...settings, emailEnabled: mailEnabled() } });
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
